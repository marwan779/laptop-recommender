package messaging

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"strings"
)

// SlackPayload defines the expected payload for notification.slack.send events.
type SlackPayload struct {
	Title    string            `json:"title"`
	Message  string            `json:"message"`
	Severity string            `json:"severity,omitempty"`
	Fields   map[string]string `json:"fields,omitempty"`
}

// EmailPayload defines the expected payload for notification.email.send events.
type EmailPayload struct {
	ToEmail       string `json:"to_email"`
	ToName        string `json:"to_name,omitempty"`
	Subject       string `json:"subject"`
	HTMLBody      string `json:"html_body,omitempty"`
	PlainTextBody string `json:"plain_text_body,omitempty"`
}

// MockSlackHandler validates and logs Slack notification commands without
// performing real HTTP calls yet.
type MockSlackHandler struct {
	Logger *slog.Logger
}

func (h *MockSlackHandler) Handle(_ context.Context, env EventEnvelope) error {
	var payload SlackPayload
	if err := json.Unmarshal(env.Payload, &payload); err != nil {
		return NewPermanentError(err)
	}
	if strings.TrimSpace(payload.Title) == "" && strings.TrimSpace(payload.Message) == "" {
		return NewPermanentError(errors.New("slack payload requires title or message"))
	}

	logger := h.Logger
	if logger == nil {
		logger = slog.Default()
	}
	logger.Info(
		"mock slack handler processed notification",
		"eventId", env.EventID,
		"correlationId", env.CorrelationID,
		"severity", payload.Severity,
		"title", payload.Title,
	)
	return nil
}

// MockEmailHandler validates and logs Email notification commands without
// performing real SMTP calls yet (masking PII).
type MockEmailHandler struct {
	Logger *slog.Logger
}

func (h *MockEmailHandler) Handle(_ context.Context, env EventEnvelope) error {
	var payload EmailPayload
	if err := json.Unmarshal(env.Payload, &payload); err != nil {
		return NewPermanentError(err)
	}
	if !strings.Contains(payload.ToEmail, "@") || strings.TrimSpace(payload.Subject) == "" {
		return NewPermanentError(errors.New("email payload requires valid to_email and subject"))
	}

	logger := h.Logger
	if logger == nil {
		logger = slog.Default()
	}
	logger.Info(
		"mock email handler processed notification",
		"eventId", env.EventID,
		"correlationId", env.CorrelationID,
		"recipient", maskEmail(payload.ToEmail),
	)
	return nil
}

func maskEmail(email string) string {
	trimmed := strings.TrimSpace(email)
	at := strings.IndexByte(trimmed, '@')
	if at <= 1 {
		return "***"
	}
	return trimmed[:1] + "***" + trimmed[at:]
}
