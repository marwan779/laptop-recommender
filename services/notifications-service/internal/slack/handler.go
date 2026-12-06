package slack

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"strings"

	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/messaging"
)

// EventPayload supports template-rendered, pre-built Block Kit, and generic Slack alerts.
type EventPayload struct {
	TemplateID   string            `json:"template_id,omitempty"`
	TemplateData json.RawMessage   `json:"template_data,omitempty"`
	Text         string            `json:"text,omitempty"`
	Blocks       []any             `json:"blocks,omitempty"`
	Title        string            `json:"title,omitempty"`
	Message      string            `json:"message,omitempty"`
	Severity     string            `json:"severity,omitempty"`
	Fields       map[string]string `json:"fields,omitempty"`
}

// Handler implements messaging.Handler to build and send notification.slack.send events.
type Handler struct {
	notifier Notifier
	logger   *slog.Logger
}

// NewHandler creates a Slack messaging handler.
func NewHandler(notifier Notifier, logger *slog.Logger) *Handler {
	if logger == nil {
		logger = slog.Default()
	}
	return &Handler{
		notifier: notifier,
		logger:   logger,
	}
}

func (h *Handler) Handle(ctx context.Context, env messaging.EventEnvelope) error {
	var payload EventPayload
	if err := json.Unmarshal(env.Payload, &payload); err != nil {
		return messaging.NewPermanentError(err)
	}

	var msg Message
	switch {
	case strings.TrimSpace(payload.TemplateID) != "":
		built, err := BuildFromTemplate(payload.TemplateID, payload.TemplateData)
		if err != nil {
			return messaging.NewPermanentError(err)
		}
		msg = built
	case strings.TrimSpace(payload.Text) != "" || len(payload.Blocks) > 0:
		text := strings.TrimSpace(payload.Text)
		if text == "" {
			text = "Lappick Notification"
		}
		msg = Message{Text: text, Blocks: payload.Blocks}
	case strings.TrimSpace(payload.Title) != "" || strings.TrimSpace(payload.Message) != "":
		msg = BuildGeneric(payload.Title, payload.Message, payload.Severity, payload.Fields)
	default:
		return messaging.NewPermanentError(errors.New("slack payload requires template_id, text/blocks, or title/message"))
	}

	if err := h.notifier.Send(ctx, msg); err != nil {
		return err
	}

	h.logger.Info(
		"slack notification handled",
		"eventId", env.EventID,
		"correlationId", env.CorrelationID,
		"templateId", payload.TemplateID,
	)
	return nil
}
