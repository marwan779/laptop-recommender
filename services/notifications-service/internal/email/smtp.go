package email

import (
	"bytes"
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/mail"
	"net/smtp"
	"net/textproto"
	"strings"
	"time"

	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/messaging"
)

// SMTPConfig holds SMTP relay settings for SMTPSender.
type SMTPConfig struct {
	Enabled     bool
	Host        string
	Port        int
	UseSTARTTLS bool
	Username    string
	Password    string
	FromEmail   string
	FromName    string
	Timeout     time.Duration
}

// SMTPSender delivers multipart/alternative emails over TLS/STARTTLS SMTP.
type SMTPSender struct {
	cfg    SMTPConfig
	logger *slog.Logger
}

// NewSMTPSender constructs an SMTPSender with safe TLS defaults.
func NewSMTPSender(cfg SMTPConfig, logger *slog.Logger) *SMTPSender {
	if cfg.Port <= 0 {
		cfg.Port = 587
	}
	if cfg.Timeout <= 0 {
		cfg.Timeout = 15 * time.Second
	}
	if logger == nil {
		logger = slog.Default()
	}
	return &SMTPSender{cfg: cfg, logger: logger}
}

func (s *SMTPSender) Send(ctx context.Context, msg Message) error {
	if !s.cfg.Enabled {
		s.logger.Info("email sending disabled; skipping delivery", "recipient", maskEmail(msg.ToEmail), "subject", msg.Subject)
		return nil
	}

	if strings.TrimSpace(s.cfg.Host) == "" || strings.TrimSpace(s.cfg.FromEmail) == "" {
		return messaging.NewPermanentError(errors.New("smtp host and from_email must be configured when email is enabled"))
	}

	toAddr, err := mail.ParseAddress(strings.TrimSpace(msg.ToEmail))
	if err != nil {
		return messaging.NewPermanentError(fmt.Errorf("invalid recipient email: %w", err))
	}

	fromHeader := formatAddress(s.cfg.FromName, s.cfg.FromEmail)
	toHeader := formatAddress(msg.ToName, toAddr.Address)
	rawMsg := buildMIME(fromHeader, toHeader, msg.Subject, msg.PlainTextBody, msg.HTMLBody)

	addr := net.JoinHostPort(s.cfg.Host, fmt.Sprintf("%d", s.cfg.Port))
	tlsCfg := &tls.Config{
		ServerName: s.cfg.Host,
		MinVersion: tls.VersionTLS12,
	}

	dialCtx, cancel := context.WithTimeout(ctx, s.cfg.Timeout)
	defer cancel()

	var conn net.Conn
	dialer := &net.Dialer{Timeout: s.cfg.Timeout}
	if s.cfg.Port == 465 && !s.cfg.UseSTARTTLS {
		conn, err = (&tls.Dialer{NetDialer: dialer, Config: tlsCfg}).DialContext(dialCtx, "tcp", addr)
	} else {
		conn, err = dialer.DialContext(dialCtx, "tcp", addr)
	}
	if err != nil {
		return fmt.Errorf("smtp dial %s: %w", addr, err)
	}

	if deadline, ok := dialCtx.Deadline(); ok {
		_ = conn.SetDeadline(deadline)
	}

	client, err := smtp.NewClient(conn, s.cfg.Host)
	if err != nil {
		_ = conn.Close()
		return fmt.Errorf("smtp client init: %w", err)
	}
	defer func() { _ = client.Close() }()

	if s.cfg.UseSTARTTLS {
		if err := client.StartTLS(tlsCfg); err != nil {
			return fmt.Errorf("smtp starttls: %w", err)
		}
	}

	if strings.TrimSpace(s.cfg.Username) != "" {
		auth := smtp.PlainAuth("", s.cfg.Username, s.cfg.Password, s.cfg.Host)
		if err := client.Auth(auth); err != nil {
			return classifySMTPError("smtp auth", err)
		}
	}

	if err := client.Mail(s.cfg.FromEmail); err != nil {
		return classifySMTPError("smtp MAIL FROM", err)
	}
	if err := client.Rcpt(toAddr.Address); err != nil {
		return classifySMTPError("smtp RCPT TO", err)
	}

	w, err := client.Data()
	if err != nil {
		return classifySMTPError("smtp DATA", err)
	}
	if _, err := w.Write(rawMsg); err != nil {
		_ = w.Close()
		return classifySMTPError("smtp write", err)
	}
	if err := w.Close(); err != nil {
		return classifySMTPError("smtp close data", err)
	}

	if err := client.Quit(); err != nil {
		s.logger.Debug("smtp quit warning", "error", err)
	}
	return nil
}

// classifySMTPError marks 5xx permanent SMTP rejections as non-retryable so they go straight to DLQ.
func classifySMTPError(op string, err error) error {
	if err == nil {
		return nil
	}
	wrapped := fmt.Errorf("%s: %w", op, err)
	var tpErr *textproto.Error
	if errors.As(err, &tpErr) && tpErr.Code >= 500 && tpErr.Code < 600 {
		return messaging.NewPermanentError(wrapped)
	}
	return wrapped
}

func formatAddress(name, address string) string {
	cleanAddr := sanitizeHeader(address)
	cleanName := sanitizeHeader(name)
	if cleanName == "" {
		return cleanAddr
	}
	return (&mail.Address{Name: cleanName, Address: cleanAddr}).String()
}

// sanitizeHeader strips CR/LF to prevent SMTP header injection.
func sanitizeHeader(v string) string {
	v = strings.ReplaceAll(v, "\r", "")
	v = strings.ReplaceAll(v, "\n", "")
	return strings.TrimSpace(v)
}

func buildMIME(from, to, subject, plainText, htmlBody string) []byte {
	boundary := fmt.Sprintf("lappick-%d", time.Now().UnixNano())
	var buf bytes.Buffer

	buf.WriteString("From: " + from + "\r\n")
	buf.WriteString("To: " + to + "\r\n")
	buf.WriteString("Subject: " + sanitizeHeader(subject) + "\r\n")
	buf.WriteString("MIME-Version: 1.0\r\n")

	if htmlBody == "" {
		buf.WriteString("Content-Type: text/plain; charset=\"utf-8\"\r\n\r\n")
		buf.WriteString(plainText)
		return buf.Bytes()
	}

	buf.WriteString("Content-Type: multipart/alternative; boundary=\"" + boundary + "\"\r\n\r\n")

	if plainText != "" {
		buf.WriteString("--" + boundary + "\r\n")
		buf.WriteString("Content-Type: text/plain; charset=\"utf-8\"\r\n\r\n")
		buf.WriteString(plainText + "\r\n")
	}

	buf.WriteString("--" + boundary + "\r\n")
	buf.WriteString("Content-Type: text/html; charset=\"utf-8\"\r\n\r\n")
	buf.WriteString(htmlBody + "\r\n")
	buf.WriteString("--" + boundary + "--\r\n")
	return buf.Bytes()
}

func maskEmail(email string) string {
	trimmed := strings.TrimSpace(email)
	at := strings.IndexByte(trimmed, '@')
	if at <= 1 {
		return "***"
	}
	return trimmed[:1] + "***" + trimmed[at:]
}
