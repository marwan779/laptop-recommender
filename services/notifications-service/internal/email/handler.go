package email

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/mail"
	"strings"

	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/messaging"
)

// EventPayload supports both template-rendered and pre-rendered email messages.
type EventPayload struct {
	ToEmail       string          `json:"to_email"`
	ToName        string          `json:"to_name,omitempty"`
	Subject       string          `json:"subject,omitempty"`
	HTMLBody      string          `json:"html_body,omitempty"`
	PlainTextBody string          `json:"plain_text_body,omitempty"`
	TemplateID    string          `json:"template_id,omitempty"`
	TemplateData  json.RawMessage `json:"template_data,omitempty"`
}

// Handler implements messaging.Handler to render and deliver notification.email.send events.
type Handler struct {
	sender   Sender
	renderer *TemplateRenderer
	logger   *slog.Logger
}

// NewHandler creates an email messaging handler.
func NewHandler(sender Sender, renderer *TemplateRenderer, logger *slog.Logger) *Handler {
	if renderer == nil {
		renderer = NewTemplateRenderer("https://lappick.site")
	}
	if logger == nil {
		logger = slog.Default()
	}
	return &Handler{
		sender:   sender,
		renderer: renderer,
		logger:   logger,
	}
}

func (h *Handler) Handle(ctx context.Context, env messaging.EventEnvelope) error {
	var payload EventPayload
	if err := json.Unmarshal(env.Payload, &payload); err != nil {
		return messaging.NewPermanentError(err)
	}

	addr, err := mail.ParseAddress(strings.TrimSpace(payload.ToEmail))
	if err != nil {
		return messaging.NewPermanentError(errors.New("invalid to_email address"))
	}

	msg := Message{
		ToEmail:       addr.Address,
		ToName:        strings.TrimSpace(payload.ToName),
		Subject:       strings.TrimSpace(payload.Subject),
		HTMLBody:      payload.HTMLBody,
		PlainTextBody: payload.PlainTextBody,
	}

	if strings.TrimSpace(payload.TemplateID) != "" {
		rendered, renderErr := h.renderer.Render(payload.TemplateID, payload.TemplateData)
		if renderErr != nil {
			return messaging.NewPermanentError(renderErr)
		}
		if msg.Subject == "" {
			msg.Subject = rendered.Subject
		}
		msg.HTMLBody = rendered.HTMLBody
		msg.PlainTextBody = rendered.PlainTextBody
	} else if msg.Subject == "" || (strings.TrimSpace(msg.HTMLBody) == "" && strings.TrimSpace(msg.PlainTextBody) == "") {
		return messaging.NewPermanentError(errors.New("raw email requires subject and html_body or plain_text_body"))
	}

	if err := h.sender.Send(ctx, msg); err != nil {
		return err
	}

	h.logger.Info(
		"email notification handled",
		"eventId", env.EventID,
		"correlationId", env.CorrelationID,
		"templateId", payload.TemplateID,
		"recipient", maskEmail(msg.ToEmail),
	)
	return nil
}
