package email

import "context"

// Message represents a ready-to-send email with both HTML and plaintext bodies.
type Message struct {
	ToEmail       string
	ToName        string
	Subject       string
	HTMLBody      string
	PlainTextBody string
}

// Sender defines the transport-agnostic email delivery contract.
type Sender interface {
	Send(ctx context.Context, msg Message) error
}
