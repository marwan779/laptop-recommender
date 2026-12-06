package messaging

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/cache"
)

type slackTestPayload struct {
	Title    string            `json:"title"`
	Message  string            `json:"message"`
	Severity string            `json:"severity,omitempty"`
	Fields   map[string]string `json:"fields,omitempty"`
}

type emailTestPayload struct {
	ToEmail       string `json:"to_email"`
	ToName        string `json:"to_name,omitempty"`
	Subject       string `json:"subject"`
	HTMLBody      string `json:"html_body,omitempty"`
	PlainTextBody string `json:"plain_text_body,omitempty"`
}

type mockSlackHandler struct {
	Logger *slog.Logger
}

func (h *mockSlackHandler) Handle(_ context.Context, env EventEnvelope) error {
	var payload slackTestPayload
	if err := json.Unmarshal(env.Payload, &payload); err != nil {
		return NewPermanentError(err)
	}
	if strings.TrimSpace(payload.Title) == "" && strings.TrimSpace(payload.Message) == "" {
		return NewPermanentError(errors.New("slack payload requires title or message"))
	}
	return nil
}

type mockEmailHandler struct {
	Logger *slog.Logger
}

func (h *mockEmailHandler) Handle(_ context.Context, env EventEnvelope) error {
	var payload emailTestPayload
	if err := json.Unmarshal(env.Payload, &payload); err != nil {
		return NewPermanentError(err)
	}
	if !strings.Contains(payload.ToEmail, "@") || strings.TrimSpace(payload.Subject) == "" {
		return NewPermanentError(errors.New("email payload requires valid to_email and subject"))
	}
	return nil
}

type brokenCache struct{}

func (b brokenCache) Get(context.Context, string) (string, error) {
	return "", errors.New("redis down")
}
func (b brokenCache) Set(context.Context, string, string, time.Duration) error {
	return errors.New("redis down")
}
func (b brokenCache) SetNX(context.Context, string, string, time.Duration) (bool, error) {
	return false, errors.New("redis down")
}
func (b brokenCache) Delete(context.Context, string) error { return errors.New("redis down") }
func (b brokenCache) Ping(context.Context) error           { return errors.New("redis down") }
func (b brokenCache) Close() error                         { return nil }

func discardLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func TestDispatcher_DeduplicatesCompletedMessagesAndRunsMockHandlers(t *testing.T) {
	mem := cache.NewMemoryProvider()
	inbox := cache.NewInboxDeduplicator(mem, 5*time.Minute, 24*time.Hour)
	dispatcher := NewDispatcher(inbox, discardLogger())

	slackCalls := 0
	mockSlack := &mockSlackHandler{Logger: discardLogger()}
	dispatcher.Register(RoutingKeySlackSend, HandlerFunc(func(ctx context.Context, env EventEnvelope) error {
		slackCalls++
		return mockSlack.Handle(ctx, env)
	}))
	dispatcher.Register(RoutingKeyEmailSend, &mockEmailHandler{Logger: discardLogger()})

	slackBody, _ := json.Marshal(EventEnvelope{
		EventID:       "evt-slack-1",
		EventType:     RoutingKeySlackSend,
		CorrelationID: "corr-1",
		Payload:       json.RawMessage(`{"title":"Catalog Ready","message":"42 laptops","severity":"info"}`),
	})

	if action := dispatcher.Dispatch(context.Background(), RoutingKeySlackSend, slackBody); action != ActionAck {
		t.Fatalf("expected ActionAck on first delivery, got %v", action)
	}
	if action := dispatcher.Dispatch(context.Background(), RoutingKeySlackSend, slackBody); action != ActionAck {
		t.Fatalf("expected ActionAck on duplicate delivery, got %v", action)
	}
	if slackCalls != 1 {
		t.Fatalf("expected mock slack handler to run once, ran %d times", slackCalls)
	}

	emailBody, _ := json.Marshal(EventEnvelope{
		EventID:       "evt-email-1",
		EventType:     RoutingKeyEmailSend,
		CorrelationID: "corr-2",
		Payload:       json.RawMessage(`{"to_email":"user@lappick.com","subject":"Verify Email"}`),
	})
	if action := dispatcher.Dispatch(context.Background(), RoutingKeyEmailSend, emailBody); action != ActionAck {
		t.Fatalf("expected ActionAck for valid email event, got %v", action)
	}
}

func TestDispatcher_FailsClosedWhenRedisDown(t *testing.T) {
	inbox := cache.NewInboxDeduplicator(brokenCache{}, 5*time.Minute, 24*time.Hour)
	dispatcher := NewDispatcher(inbox, discardLogger())

	called := false
	dispatcher.Register(RoutingKeyEmailSend, HandlerFunc(func(context.Context, EventEnvelope) error {
		called = true
		return nil
	}))

	body, _ := json.Marshal(EventEnvelope{
		EventID:   "evt-outage-1",
		EventType: RoutingKeyEmailSend,
		Payload:   json.RawMessage(`{"to_email":"user@lappick.com","subject":"Test"}`),
	})

	if action := dispatcher.Dispatch(context.Background(), RoutingKeyEmailSend, body); action != ActionRetry {
		t.Fatalf("expected ActionRetry (fail-closed) when Redis is down, got %v", action)
	}
	if called {
		t.Fatal("handler must not execute when inbox cannot verify deduplication")
	}
}

func TestDispatcher_ReleasesClaimOnTransientErrorAndDeadLettersPermanent(t *testing.T) {
	mem := cache.NewMemoryProvider()
	inbox := cache.NewInboxDeduplicator(mem, 5*time.Minute, 24*time.Hour)
	dispatcher := NewDispatcher(inbox, discardLogger())

	attempts := 0
	dispatcher.Register(RoutingKeyEmailSend, HandlerFunc(func(context.Context, EventEnvelope) error {
		attempts++
		if attempts == 1 {
			return errors.New("smtp temporary timeout")
		}
		return nil
	}))

	body, _ := json.Marshal(EventEnvelope{
		EventID:   "evt-retry-1",
		EventType: RoutingKeyEmailSend,
		Payload:   json.RawMessage(`{"to_email":"user@lappick.com","subject":"Retry"}`),
	})

	if action := dispatcher.Dispatch(context.Background(), RoutingKeyEmailSend, body); action != ActionRetry {
		t.Fatalf("expected ActionRetry on transient error, got %v", action)
	}
	if action := dispatcher.Dispatch(context.Background(), RoutingKeyEmailSend, body); action != ActionAck {
		t.Fatalf("expected ActionAck on retry after claim release, got %v", action)
	}
	if attempts != 2 {
		t.Fatalf("expected 2 attempts, got %d", attempts)
	}

	if action := dispatcher.Dispatch(context.Background(), RoutingKeyEmailSend, []byte(`not-json`)); action != ActionDeadLetter {
		t.Fatalf("expected ActionDeadLetter for malformed json, got %v", action)
	}

	dispatcher.Register(RoutingKeySlackSend, &mockSlackHandler{Logger: discardLogger()})
	badSlack, _ := json.Marshal(EventEnvelope{
		EventID:   "evt-bad-slack",
		EventType: RoutingKeySlackSend,
		Payload:   json.RawMessage(`{}`),
	})
	if action := dispatcher.Dispatch(context.Background(), RoutingKeySlackSend, badSlack); action != ActionDeadLetter {
		t.Fatalf("expected ActionDeadLetter on permanent payload error, got %v", action)
	}
}

func TestDispatcher_DeadLettersAfterMaxRetries(t *testing.T) {
	mem := cache.NewMemoryProvider()
	inbox := cache.NewInboxDeduplicator(mem, 5*time.Minute, 24*time.Hour)
	dispatcher := NewDispatcherWithConfig(inbox, 3, discardLogger())

	dispatcher.Register(RoutingKeyEmailSend, HandlerFunc(func(context.Context, EventEnvelope) error {
		return errors.New("smtp transient timeout")
	}))

	body, _ := json.Marshal(EventEnvelope{
		EventID:   "evt-poison-1",
		EventType: RoutingKeyEmailSend,
		Payload:   json.RawMessage(`{"to_email":"user@lappick.com","subject":"Test"}`),
	})

	if action := dispatcher.Dispatch(context.Background(), RoutingKeyEmailSend, body); action != ActionRetry {
		t.Fatalf("expected ActionRetry on attempt 1, got %v", action)
	}
	if action := dispatcher.Dispatch(context.Background(), RoutingKeyEmailSend, body); action != ActionRetry {
		t.Fatalf("expected ActionRetry on attempt 2, got %v", action)
	}
	if action := dispatcher.Dispatch(context.Background(), RoutingKeyEmailSend, body); action != ActionDeadLetter {
		t.Fatalf("expected ActionDeadLetter on max attempt 3, got %v", action)
	}
}
