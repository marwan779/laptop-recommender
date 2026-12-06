package messaging

import (
	"context"
	"encoding/json"
	"log/slog"
	"strings"
	"sync"

	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/cache"
)

// DeliveryAction tells the broker transport how to settle a delivery.
type DeliveryAction int

const (
	ActionAck DeliveryAction = iota
	ActionRetry
	ActionDeadLetter
)

// Dispatcher routes incoming broker messages through the fail-closed Inbox
// deduplicator before invoking the registered Handler.
type Dispatcher struct {
	inbox    *cache.InboxDeduplicator
	logger   *slog.Logger
	mu       sync.RWMutex
	handlers map[string]Handler
}

// NewDispatcher constructs an Inbox-backed message dispatcher.
func NewDispatcher(inbox *cache.InboxDeduplicator, logger *slog.Logger) *Dispatcher {
	if logger == nil {
		logger = slog.Default()
	}
	return &Dispatcher{
		inbox:    inbox,
		logger:   logger,
		handlers: make(map[string]Handler),
	}
}

// Register binds a Handler to a routing key.
func (d *Dispatcher) Register(routingKey string, handler Handler) {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.handlers[routingKey] = handler
}

// Dispatch parses raw JSON, enforces fail-closed Inbox idempotency, invokes the
// matching handler, and returns the exact broker settlement action.
func (d *Dispatcher) Dispatch(ctx context.Context, routingKey string, body []byte) DeliveryAction {
	var env EventEnvelope
	if err := json.Unmarshal(body, &env); err != nil {
		d.logger.Error("dead-lettering malformed message envelope", "routingKey", routingKey, "error", err)
		return ActionDeadLetter
	}

	env.EventID = strings.TrimSpace(env.EventID)
	if env.EventID == "" {
		d.logger.Error("dead-lettering message missing event_id", "routingKey", routingKey)
		return ActionDeadLetter
	}

	key := strings.TrimSpace(routingKey)
	if key == "" {
		key = strings.TrimSpace(env.EventType)
	}

	d.mu.RLock()
	handler, ok := d.handlers[key]
	d.mu.RUnlock()
	if !ok {
		d.logger.Warn("dead-lettering unhandled routing key", "routingKey", key, "eventId", env.EventID)
		return ActionDeadLetter
	}

	claim, err := d.inbox.Claim(ctx, env.EventID)
	if err != nil {
		// Fail closed: do not send notifications when Redis is unreachable.
		d.logger.Warn("inbox unavailable; requeueing message (fail-closed)", "eventId", env.EventID, "error", err)
		return ActionRetry
	}

	switch claim {
	case cache.ClaimDuplicateCompleted:
		d.logger.Debug("dropping duplicate completed message", "eventId", env.EventID, "routingKey", key)
		return ActionAck
	case cache.ClaimInFlightElsewhere:
		d.logger.Debug("message currently in-flight elsewhere; requeueing", "eventId", env.EventID, "routingKey", key)
		return ActionRetry
	}

	if err := handler.Handle(ctx, env); err != nil {
		if relErr := d.inbox.Release(ctx, env.EventID); relErr != nil {
			d.logger.Warn("failed to release inbox claim after handler error", "eventId", env.EventID, "error", relErr)
		}
		if IsPermanent(err) {
			d.logger.Error("permanent handler failure; dead-lettering", "eventId", env.EventID, "routingKey", key, "error", err)
			return ActionDeadLetter
		}
		d.logger.Warn("transient handler failure; retrying", "eventId", env.EventID, "routingKey", key, "error", err)
		return ActionRetry
	}

	if err := d.inbox.MarkCompleted(ctx, env.EventID); err != nil {
		d.logger.Warn("failed to mark inbox completed after delivery", "eventId", env.EventID, "error", err)
	}
	return ActionAck
}
