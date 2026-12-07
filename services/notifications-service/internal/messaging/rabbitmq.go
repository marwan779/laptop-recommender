package messaging

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"
)

const (
	slackQueueName = "notifications.slack.queue"
	emailQueueName = "notifications.email.queue"
	dlqQueueName   = "notifications.dlq"
)

// RabbitMQConfig holds connection and topology settings for RabbitMQConsumer.
type RabbitMQConfig struct {
	URL            string
	ExchangeName   string
	DLXName        string
	PrefetchCount  int
	HandlerTimeout time.Duration
}

// RabbitMQConsumer implements Consumer backed by amqp091-go with automatic
// reconnect, DLX topology declaration, and graceful shutdown.
type RabbitMQConsumer struct {
	cfg        RabbitMQConfig
	dispatcher *Dispatcher
	logger     *slog.Logger

	mu   sync.RWMutex
	conn *amqp.Connection
}

// NewRabbitMQConsumer creates a RabbitMQConsumer bound to dispatcher.
func NewRabbitMQConsumer(cfg RabbitMQConfig, dispatcher *Dispatcher, logger *slog.Logger) *RabbitMQConsumer {
	if cfg.ExchangeName == "" {
		cfg.ExchangeName = "laptop_events"
	}
	if cfg.DLXName == "" {
		cfg.DLXName = "laptop_events.dlx"
	}
	if cfg.PrefetchCount <= 0 {
		cfg.PrefetchCount = 10
	}
	if cfg.HandlerTimeout <= 0 {
		cfg.HandlerTimeout = 30 * time.Second
	}
	if logger == nil {
		logger = slog.Default()
	}
	return &RabbitMQConsumer{
		cfg:        cfg,
		dispatcher: dispatcher,
		logger:     logger,
	}
}

func (c *RabbitMQConsumer) Register(routingKey string, handler Handler) {
	c.dispatcher.Register(routingKey, handler)
}

// Start runs the reconnect + consume loop until ctx is canceled.
func (c *RabbitMQConsumer) Start(ctx context.Context) error {
	backoff := 2 * time.Second
	const maxBackoff = 30 * time.Second

	for {
		if ctx.Err() != nil {
			return nil
		}

		err := c.connectAndConsume(ctx)
		if ctx.Err() != nil {
			return nil
		}

		c.logger.Warn("rabbitmq consumer disconnected; reconnecting", "error", err, "retryIn", backoff.String())
		select {
		case <-ctx.Done():
			return nil
		case <-time.After(backoff):
		}

		backoff *= 2
		if backoff > maxBackoff {
			backoff = maxBackoff
		}
	}
}

func (c *RabbitMQConsumer) connectAndConsume(ctx context.Context) error {
	conn, err := amqp.DialConfig(c.cfg.URL, amqp.Config{
		Dial: amqp.DefaultDial(5 * time.Second),
	})
	if err != nil {
		return fmt.Errorf("dial rabbitmq: %w", err)
	}

	c.mu.Lock()
	c.conn = conn
	c.mu.Unlock()
	defer func() {
		c.mu.Lock()
		if c.conn == conn {
			c.conn = nil
		}
		c.mu.Unlock()
		_ = conn.Close()
	}()

	ch, err := conn.Channel()
	if err != nil {
		return fmt.Errorf("open channel: %w", err)
	}
	defer func() { _ = ch.Close() }()

	if err := c.declareTopology(ch); err != nil {
		return err
	}

	if err := ch.Qos(c.cfg.PrefetchCount, 0, false); err != nil {
		return fmt.Errorf("set qos: %w", err)
	}

	slackDeliveries, err := ch.Consume(slackQueueName, "notifications-slack-consumer", false, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("consume %s: %w", slackQueueName, err)
	}

	emailDeliveries, err := ch.Consume(emailQueueName, "notifications-email-consumer", false, false, false, false, nil)
	if err != nil {
		return fmt.Errorf("consume %s: %w", emailQueueName, err)
	}

	c.logger.Info(
		"rabbitmq consumer connected",
		"exchange", c.cfg.ExchangeName,
		"dlx", c.cfg.DLXName,
		"prefetch", c.cfg.PrefetchCount,
	)

	connClosed := conn.NotifyClose(make(chan *amqp.Error, 1))
	sem := make(chan struct{}, c.cfg.PrefetchCount)
	var wg sync.WaitGroup

	consumeLoop := func(queue string, deliveries <-chan amqp.Delivery) {
		defer wg.Done()
		for {
			select {
			case <-ctx.Done():
				return
			case d, ok := <-deliveries:
				if !ok {
					return
				}
				select {
				case sem <- struct{}{}:
				case <-ctx.Done():
					return
				}
				wg.Add(1)
				go func(delivery amqp.Delivery) {
					defer wg.Done()
					defer func() { <-sem }()
					c.handleDelivery(ctx, delivery)
				}(d)
			}
		}
	}

	wg.Add(2)
	go consumeLoop(slackQueueName, slackDeliveries)
	go consumeLoop(emailQueueName, emailDeliveries)

	select {
	case <-ctx.Done():
		_ = ch.Cancel("notifications-slack-consumer", false)
		_ = ch.Cancel("notifications-email-consumer", false)
		wg.Wait()
		return nil
	case amqpErr := <-connClosed:
		wg.Wait()
		if amqpErr == nil {
			return errors.New("connection closed")
		}
		return amqpErr
	}
}

type amqpTopologyChannel interface {
	ExchangeDeclare(name, kind string, durable, autoDelete, internal, noWait bool, args amqp.Table) error
	QueueDeclare(name string, durable, autoDelete, exclusive, noWait bool, args amqp.Table) (amqp.Queue, error)
	QueueBind(name, key, exchange string, noWait bool, args amqp.Table) error
}

func (c *RabbitMQConsumer) declareTopology(ch amqpTopologyChannel) error {
	if err := ch.ExchangeDeclare(c.cfg.ExchangeName, "topic", true, false, false, false, nil); err != nil {
		return fmt.Errorf("declare exchange %s: %w", c.cfg.ExchangeName, err)
	}
	if err := ch.ExchangeDeclare(c.cfg.DLXName, "topic", true, false, false, false, nil); err != nil {
		return fmt.Errorf("declare dlx %s: %w", c.cfg.DLXName, err)
	}

	if _, err := ch.QueueDeclare(dlqQueueName, true, false, false, false, nil); err != nil {
		return fmt.Errorf("declare dlq %s: %w", dlqQueueName, err)
	}
	if err := ch.QueueBind(dlqQueueName, "#", c.cfg.DLXName, false, nil); err != nil {
		return fmt.Errorf("bind dlq %s: %w", dlqQueueName, err)
	}

	queueArgs := amqp.Table{
		"x-dead-letter-exchange": c.cfg.DLXName,
	}

	for _, binding := range []struct {
		queue      string
		routingKey string
	}{
		{queue: slackQueueName, routingKey: RoutingKeySlackSend},
		{queue: emailQueueName, routingKey: RoutingKeyEmailSend},
	} {
		if _, err := ch.QueueDeclare(binding.queue, true, false, false, false, queueArgs); err != nil {
			return fmt.Errorf("declare queue %s: %w", binding.queue, err)
		}
		if err := ch.QueueBind(binding.queue, binding.routingKey, c.cfg.ExchangeName, false, nil); err != nil {
			return fmt.Errorf("bind queue %s: %w", binding.queue, err)
		}
	}

	return nil
}

func (c *RabbitMQConsumer) handleDelivery(ctx context.Context, d amqp.Delivery) {
	deliveryCtx, cancel := context.WithTimeout(ctx, c.cfg.HandlerTimeout)
	defer cancel()

	action := c.dispatcher.Dispatch(deliveryCtx, d.RoutingKey, d.Body)
	switch action {
	case ActionAck:
		if err := d.Ack(false); err != nil {
			c.logger.Warn("failed to ack message", "routingKey", d.RoutingKey, "error", err)
		}
	case ActionRetry:
		// Brief backoff before requeueing to avoid tight spin loops on Redis/transient blips.
		select {
		case <-ctx.Done():
		case <-time.After(2 * time.Second):
		}
		if err := d.Nack(false, true); err != nil {
			c.logger.Warn("failed to nack-requeue message", "routingKey", d.RoutingKey, "error", err)
		}
	case ActionDeadLetter:
		if err := d.Nack(false, false); err != nil {
			c.logger.Warn("failed to dead-letter message", "routingKey", d.RoutingKey, "error", err)
		}
	}
}

func (c *RabbitMQConsumer) Ping(_ context.Context) error {
	c.mu.RLock()
	conn := c.conn
	c.mu.RUnlock()
	if conn == nil || conn.IsClosed() {
		return errors.New("rabbitmq connection is not open")
	}
	return nil
}

func (c *RabbitMQConsumer) Close() error {
	c.mu.Lock()
	conn := c.conn
	c.conn = nil
	c.mu.Unlock()
	if conn != nil && !conn.IsClosed() {
		return conn.Close()
	}
	return nil
}
