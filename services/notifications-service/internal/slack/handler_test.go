package slack

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/messaging"
)

type spyNotifier struct {
	sent []Message
}

func (s *spyNotifier) Send(_ context.Context, msg Message) error {
	s.sent = append(s.sent, msg)
	return nil
}

func discardLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func TestHandler_DispatchesTemplateAndGenericSlackMessages(t *testing.T) {
	spy := &spyNotifier{}
	h := NewHandler(spy, discardLogger())

	tplEnv := messaging.EventEnvelope{
		EventID:   "evt-slack-tpl",
		EventType: messaging.RoutingKeySlackSend,
		Payload:   json.RawMessage(`{"template_id":"catalog_awaiting_review","template_data":{"batch_id":"b1","s3_bucket":"bkt","s3_key":"catalogs/b1.json","total_laptops":50,"duration_seconds":12.1,"pointers_count":2}}`),
	}
	if err := h.Handle(context.Background(), tplEnv); err != nil {
		t.Fatalf("expected template slack message to succeed, got %v", err)
	}

	genericEnv := messaging.EventEnvelope{
		EventID:   "evt-slack-gen",
		EventType: messaging.RoutingKeySlackSend,
		Payload:   json.RawMessage(`{"title":"Heads up","message":"Queue healthy","severity":"info"}`),
	}
	if err := h.Handle(context.Background(), genericEnv); err != nil {
		t.Fatalf("expected generic slack message to succeed, got %v", err)
	}

	if len(spy.sent) != 2 {
		t.Fatalf("expected 2 slack messages sent, got %d", len(spy.sent))
	}

	badEnv := messaging.EventEnvelope{
		EventID:   "evt-slack-bad",
		EventType: messaging.RoutingKeySlackSend,
		Payload:   json.RawMessage(`{}`),
	}
	if err := h.Handle(context.Background(), badEnv); !messaging.IsPermanent(err) {
		t.Fatalf("expected PermanentError on empty payload, got %v", err)
	}
}

func TestWebhookNotifier_ClassifiesHTTPResponses(t *testing.T) {
	statusCode := http.StatusOK
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(statusCode)
	}))
	defer srv.Close()

	notifier := NewWebhookNotifier(WebhookConfig{
		Enabled:    true,
		WebhookURL: srv.URL,
		Timeout:    5 * time.Second,
	}, discardLogger(), srv.Client())

	if err := notifier.Send(context.Background(), Message{Text: "ok"}); err != nil {
		t.Fatalf("expected 200 OK to succeed, got %v", err)
	}

	statusCode = http.StatusBadRequest
	err := notifier.Send(context.Background(), Message{Text: "bad"})
	if !messaging.IsPermanent(err) {
		t.Fatalf("expected 400 Bad Request to be PermanentError, got %v", err)
	}

	statusCode = http.StatusServiceUnavailable
	err = notifier.Send(context.Background(), Message{Text: "retry"})
	if err == nil || messaging.IsPermanent(err) {
		t.Fatalf("expected 503 to be transient retryable error, got %v", err)
	}
}
