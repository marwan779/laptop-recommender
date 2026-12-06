package slack

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/messaging"
)

// WebhookConfig holds configuration for SlackWebhookNotifier.
type WebhookConfig struct {
	Enabled    bool
	WebhookURL string
	Timeout    time.Duration
}

// WebhookNotifier posts Block Kit JSON payloads to a Slack Incoming Webhook.
type WebhookNotifier struct {
	cfg    WebhookConfig
	client *http.Client
	logger *slog.Logger
}

// NewWebhookNotifier constructs a WebhookNotifier with bounded HTTP timeouts.
func NewWebhookNotifier(cfg WebhookConfig, logger *slog.Logger, client *http.Client) *WebhookNotifier {
	if cfg.Timeout <= 0 {
		cfg.Timeout = 10 * time.Second
	}
	if client == nil {
		client = &http.Client{Timeout: cfg.Timeout}
	}
	if logger == nil {
		logger = slog.Default()
	}
	return &WebhookNotifier{
		cfg:    cfg,
		client: client,
		logger: logger,
	}
}

func (w *WebhookNotifier) Send(ctx context.Context, msg Message) error {
	if !w.cfg.Enabled {
		w.logger.Info("slack notifications disabled; skipping delivery", "text", truncate(msg.Text, 120))
		return nil
	}

	rawURL := strings.TrimSpace(w.cfg.WebhookURL)
	parsed, err := url.Parse(rawURL)
	if err != nil || parsed.Scheme != "https" || parsed.Host == "" {
		return messaging.NewPermanentError(errors.New("slack webhook url must be a valid https URL"))
	}

	body, err := json.Marshal(msg)
	if err != nil {
		return messaging.NewPermanentError(fmt.Errorf("marshal slack payload: %w", err))
	}

	reqCtx, cancel := context.WithTimeout(ctx, w.cfg.Timeout)
	defer cancel()

	req, err := http.NewRequestWithContext(reqCtx, http.MethodPost, rawURL, bytes.NewReader(body))
	if err != nil {
		return messaging.NewPermanentError(fmt.Errorf("build slack request: %w", err))
	}
	req.Header.Set("Content-Type", "application/json; charset=utf-8")

	resp, err := w.client.Do(req)
	if err != nil {
		return fmt.Errorf("post slack webhook: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		return nil
	}

	respSnippet, _ := io.ReadAll(io.LimitReader(resp.Body, 300))
	if resp.StatusCode >= 400 && resp.StatusCode < 500 && resp.StatusCode != http.StatusTooManyRequests {
		return messaging.NewPermanentError(
			fmt.Errorf("slack webhook rejected payload with HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(respSnippet))),
		)
	}

	return fmt.Errorf("slack webhook transient HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(respSnippet)))
}
