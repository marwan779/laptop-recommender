package messaging

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"testing"
	"time"

	amqp "github.com/rabbitmq/amqp091-go"

	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/cache"
)

type spyAcknowledger struct {
	acked       int
	nacked      int
	lastRequeue bool
}

func (s *spyAcknowledger) Ack(tag uint64, multiple bool) error {
	s.acked++
	return nil
}

func (s *spyAcknowledger) Nack(tag uint64, multiple bool, requeue bool) error {
	s.nacked++
	s.lastRequeue = requeue
	return nil
}

func (s *spyAcknowledger) Reject(tag uint64, requeue bool) error {
	return nil
}

func TestRabbitMQConsumer_DefaultsAndDeliveries(t *testing.T) {
	inner := errors.New("bad input")
	perm := NewPermanentError(inner)
	if !errors.Is(perm, inner) {
		t.Fatalf("expected PermanentError.Unwrap to return inner error")
	}

	inbox := cache.NewInboxDeduplicator(cache.NewMemoryProvider(), 0, 0)
	disp := NewDispatcher(inbox, slog.New(slog.NewTextHandler(io.Discard, nil)))
	c := NewRabbitMQConsumer(RabbitMQConfig{URL: "amqp://guest:guest@127.0.0.1:5672/"}, disp, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if c.cfg.ExchangeName != "laptop_events" || c.cfg.PrefetchCount != 10 {
		t.Fatalf("unexpected defaults: %+v", c.cfg)
	}

	if err := c.Ping(context.Background()); err == nil {
		t.Fatalf("expected Ping error when disconnected")
	}
	if err := c.Close(); err != nil {
		t.Fatalf("expected Close nil when disconnected, got %v", err)
	}

	canceledCtx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := c.Start(canceledCtx); err != nil {
		t.Fatalf("expected Start on canceled context to return nil, got %v", err)
	}

	c.Register("route.ok", HandlerFunc(func(ctx context.Context, env EventEnvelope) error {
		return nil
	}))
	c.Register("route.perm", HandlerFunc(func(ctx context.Context, env EventEnvelope) error {
		return NewPermanentError(errors.New("fatal"))
	}))

	// 1. Ack on success
	ackSpy := &spyAcknowledger{}
	c.handleDelivery(context.Background(), amqp.Delivery{
		Acknowledger: ackSpy,
		RoutingKey:   "route.ok",
		Body:         []byte(`{"event_id":"e1","event_type":"route.ok","payload":{}}`),
	})
	if ackSpy.acked != 1 {
		t.Fatalf("expected Ack count 1, got %d", ackSpy.acked)
	}

	// 2. Dead-letter (Nack requeue=false) on permanent error
	permSpy := &spyAcknowledger{}
	c.handleDelivery(context.Background(), amqp.Delivery{
		Acknowledger: permSpy,
		RoutingKey:   "route.perm",
		Body:         []byte(`{"event_id":"e2","event_type":"route.perm","payload":{}}`),
	})
	if permSpy.nacked != 1 || permSpy.lastRequeue {
		t.Fatalf("expected Nack(requeue=false), got nacked=%d requeue=%v", permSpy.nacked, permSpy.lastRequeue)
	}

	// 3. Retry (Nack requeue=true) when ctx cancels backoff immediately
	retryCtx, retryCancel := context.WithCancel(context.Background())
	retryCancel()
	retryInbox := cache.NewInboxDeduplicator(cache.NewMemoryProvider(), 0, 0)
	retryDisp := NewDispatcherWithConfig(retryInbox, 3, nil)
	retryDisp.Register("route.tmp", HandlerFunc(func(ctx context.Context, env EventEnvelope) error {
		return errors.New("transient")
	}))
	rc := NewRabbitMQConsumer(RabbitMQConfig{}, retryDisp, nil)
	retrySpy := &spyAcknowledger{}
	rc.handleDelivery(retryCtx, amqp.Delivery{
		Acknowledger: retrySpy,
		RoutingKey:   "route.tmp",
		Body:         []byte(`{"event_id":"e3","event_type":"route.tmp","payload":{}}`),
	})
	if retrySpy.nacked != 1 || !retrySpy.lastRequeue {
		t.Fatalf("expected Nack(requeue=true), got nacked=%d requeue=%v", retrySpy.nacked, retrySpy.lastRequeue)
	}

	// 4. declareTopology success + error branches
	fakeCh := &fakeTopologyChannel{}
	if err := c.declareTopology(fakeCh); err != nil {
		t.Fatalf("expected declareTopology to succeed, got %v", err)
	}
	if len(fakeCh.exchanges) != 2 || len(fakeCh.queues) != 3 || len(fakeCh.bindings) != 3 {
		t.Fatalf("unexpected topology counts: ex=%d q=%d b=%d", len(fakeCh.exchanges), len(fakeCh.queues), len(fakeCh.bindings))
	}

	for failAt := 1; failAt <= 8; failAt++ {
		if err := c.declareTopology(&fakeTopologyChannel{failAtStep: failAt}); err == nil {
			t.Fatalf("expected error at step %d", failAt)
		}
	}

	// 5. Start reconnect loop exits when ctx canceled during dial backoff
	dialCtx, dialCancel := context.WithTimeout(context.Background(), 40*time.Millisecond)
	defer dialCancel()
	badConn := NewRabbitMQConsumer(RabbitMQConfig{URL: "amqp://127.0.0.1:1/"}, disp, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err := badConn.Start(dialCtx); err != nil {
		t.Fatalf("expected Start to exit cleanly on ctx cancel, got %v", err)
	}

	// 6. Dispatcher edge paths: invalid JSON, unknown route, max retries exhausted
	d2 := NewDispatcherWithConfig(cache.NewInboxDeduplicator(cache.NewMemoryProvider(), 0, 0), 0, nil)
	if act := d2.Dispatch(context.Background(), "k", []byte(`{bad`)); act != ActionDeadLetter {
		t.Fatalf("expected ActionDeadLetter on bad json, got %v", act)
	}
	if act := d2.Dispatch(context.Background(), "unknown", []byte(`{"event_id":"u1","payload":{}}`)); act != ActionDeadLetter {
		t.Fatalf("expected ActionDeadLetter on unknown route, got %v", act)
	}
	d2.Register("flaky", HandlerFunc(func(ctx context.Context, env EventEnvelope) error {
		return errors.New("transient")
	}))
	d2.maxRetries = 2
	if act := d2.Dispatch(context.Background(), "flaky", []byte(`{"event_id":"f1","payload":{}}`)); act != ActionRetry {
		t.Fatalf("expected ActionRetry on first failure, got %v", act)
	}
	if act := d2.Dispatch(context.Background(), "flaky", []byte(`{"event_id":"f1","payload":{}}`)); act != ActionDeadLetter {
		t.Fatalf("expected ActionDeadLetter after retries exhausted, got %v", act)
	}
}

type fakeTopologyChannel struct {
	step       int
	failAtStep int
	exchanges  []string
	queues     []string
	bindings   []string
}

func (f *fakeTopologyChannel) ExchangeDeclare(name, _ string, _, _, _, _ bool, _ amqp.Table) error {
	f.step++
	if f.step == f.failAtStep {
		return errors.New("exchange err")
	}
	f.exchanges = append(f.exchanges, name)
	return nil
}

func (f *fakeTopologyChannel) QueueDeclare(name string, _, _, _, _ bool, _ amqp.Table) (amqp.Queue, error) {
	f.step++
	if f.step == f.failAtStep {
		return amqp.Queue{}, errors.New("queue err")
	}
	f.queues = append(f.queues, name)
	return amqp.Queue{Name: name}, nil
}

func (f *fakeTopologyChannel) QueueBind(name, _, _ string, _ bool, _ amqp.Table) error {
	f.step++
	if f.step == f.failAtStep {
		return errors.New("bind err")
	}
	f.bindings = append(f.bindings, name)
	return nil
}
