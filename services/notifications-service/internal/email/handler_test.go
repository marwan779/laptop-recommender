package email

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"testing"

	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/messaging"
)

type spySender struct {
	sent []Message
}

func (s *spySender) Send(_ context.Context, msg Message) error {
	s.sent = append(s.sent, msg)
	return nil
}

func TestHandler_DispatchesTemplateAndRawEmails(t *testing.T) {
	spy := &spySender{}
	handler := NewHandler(spy, NewTemplateRenderer("https://lappick.com"), slog.New(slog.NewTextHandler(io.Discard, nil)))

	tplEnv := messaging.EventEnvelope{
		EventID:   "evt-1",
		EventType: messaging.RoutingKeyEmailSend,
		Payload:   json.RawMessage(`{"to_email":"user@lappick.com","to_name":"User","template_id":"email_verification","template_data":{"recipient_name":"User","preferred_language":"en","verification_url":"https://lappick.com/verify-email?token=xyz","expires_in_minutes":30}}`),
	}
	if err := handler.Handle(context.Background(), tplEnv); err != nil {
		t.Fatalf("expected template email to succeed, got %v", err)
	}

	rawEnv := messaging.EventEnvelope{
		EventID:   "evt-2",
		EventType: messaging.RoutingKeyEmailSend,
		Payload:   json.RawMessage(`{"to_email":"admin@lappick.com","subject":"Hello","plain_text_body":"Plain text"}`),
	}
	if err := handler.Handle(context.Background(), rawEnv); err != nil {
		t.Fatalf("expected raw email to succeed, got %v", err)
	}

	if len(spy.sent) != 2 {
		t.Fatalf("expected 2 emails sent, got %d", len(spy.sent))
	}

	badEmailEnv := messaging.EventEnvelope{
		EventID:   "evt-3",
		EventType: messaging.RoutingKeyEmailSend,
		Payload:   json.RawMessage(`{"to_email":"not-an-email","subject":"Hi","plain_text_body":"Body"}`),
	}
	err := handler.Handle(context.Background(), badEmailEnv)
	if !messaging.IsPermanent(err) {
		t.Fatalf("expected PermanentError for invalid email, got %v", err)
	}

	unknownTplEnv := messaging.EventEnvelope{
		EventID:   "evt-4",
		EventType: messaging.RoutingKeyEmailSend,
		Payload:   json.RawMessage(`{"to_email":"user@lappick.com","template_id":"does_not_exist","template_data":{}}`),
	}
	err = handler.Handle(context.Background(), unknownTplEnv)
	if !messaging.IsPermanent(err) {
		t.Fatalf("expected PermanentError for unknown template, got %v", err)
	}
}
