package messaging

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
)

// Routing keys for notification commands on the laptop_events exchange.
const (
	RoutingKeySlackSend = "notification.slack.send"
	RoutingKeyEmailSend = "notification.email.send"
)

// EventEnvelope matches the standard inter-service RabbitMQ message contract.
type EventEnvelope struct {
	EventID       string          `json:"event_id"`
	EventType     string          `json:"event_type"`
	Timestamp     string          `json:"timestamp"`
	CorrelationID string          `json:"correlation_id"`
	Payload       json.RawMessage `json:"payload"`
}

// Handler processes a single validated EventEnvelope.
type Handler interface {
	Handle(ctx context.Context, env EventEnvelope) error
}

// HandlerFunc adapts a function into a Handler.
type HandlerFunc func(ctx context.Context, env EventEnvelope) error

func (f HandlerFunc) Handle(ctx context.Context, env EventEnvelope) error {
	return f(ctx, env)
}

// Consumer defines the transport-agnostic message broker consumer contract.
type Consumer interface {
	Register(routingKey string, handler Handler)
	Start(ctx context.Context) error
	Ping(ctx context.Context) error
	Close() error
}

// PermanentError marks failures that should go straight to the DLQ without retry.
type PermanentError struct {
	Err error
}

func (e *PermanentError) Error() string {
	return fmt.Sprintf("permanent error: %v", e.Err)
}

func (e *PermanentError) Unwrap() error {
	return e.Err
}

// NewPermanentError wraps an error as non-retryable.
func NewPermanentError(err error) error {
	return &PermanentError{Err: err}
}

// IsPermanent reports whether err (or any wrapped error) is a PermanentError.
func IsPermanent(err error) bool {
	var perm *PermanentError
	return errors.As(err, &perm)
}
