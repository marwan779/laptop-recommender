package slack

import "context"

// Message represents a Slack Incoming Webhook payload (fallback text + Block Kit blocks).
type Message struct {
	Text   string `json:"text"`
	Blocks []any  `json:"blocks,omitempty"`
}

// Notifier defines the transport-agnostic Slack delivery contract.
type Notifier interface {
	Send(ctx context.Context, msg Message) error
}
