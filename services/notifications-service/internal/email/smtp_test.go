package email

import (
	"bufio"
	"context"
	"net"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/messaging"
)

func startMockSMTPServer(t *testing.T) (string, int, func()) {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen mock smtp: %v", err)
	}
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			go func(c net.Conn) {
				defer c.Close()
				_, _ = c.Write([]byte("220 localhost ESMTP mock\r\n"))
				r := bufio.NewReader(c)
				inData := false
				for {
					line, err := r.ReadString('\n')
					if err != nil {
						return
					}
					trimmed := strings.TrimRight(line, "\r\n")
					if inData {
						if trimmed == "." {
							inData = false
							_, _ = c.Write([]byte("250 2.0.0 OK queued\r\n"))
						}
						continue
					}
					upper := strings.ToUpper(trimmed)
					switch {
					case strings.HasPrefix(upper, "EHLO") || strings.HasPrefix(upper, "HELO"):
						_, _ = c.Write([]byte("250-localhost\r\n250 OK\r\n"))
					case strings.HasPrefix(upper, "MAIL FROM") || strings.HasPrefix(upper, "RCPT TO"):
						_, _ = c.Write([]byte("250 OK\r\n"))
					case upper == "DATA":
						inData = true
						_, _ = c.Write([]byte("354 End data with <CR><LF>.<CR><LF>\r\n"))
					case upper == "QUIT":
						_, _ = c.Write([]byte("221 Bye\r\n"))
						return
					default:
						_, _ = c.Write([]byte("250 OK\r\n"))
					}
				}
			}(conn)
		}
	}()

	host, portStr, _ := net.SplitHostPort(ln.Addr().String())
	port, _ := strconv.Atoi(portStr)
	return host, port, func() { _ = ln.Close() }
}

func TestSMTPSender_SendAndHelpers(t *testing.T) {
	disabled := NewSMTPSender(SMTPConfig{Enabled: false}, nil)
	if err := disabled.Send(context.Background(), Message{ToEmail: "a@b.com", Subject: "Hi"}); err != nil {
		t.Fatalf("expected disabled sender to skip cleanly, got %v", err)
	}

	noCfg := NewSMTPSender(SMTPConfig{Enabled: true}, nil)
	if err := noCfg.Send(context.Background(), Message{ToEmail: "a@b.com"}); !messaging.IsPermanent(err) {
		t.Fatalf("expected PermanentError when Host/FromEmail missing, got %v", err)
	}

	badRecip := NewSMTPSender(SMTPConfig{Enabled: true, Host: "127.0.0.1", FromEmail: "noreply@lappick.site"}, nil)
	if err := badRecip.Send(context.Background(), Message{ToEmail: "not-an-email"}); !messaging.IsPermanent(err) {
		t.Fatalf("expected PermanentError for invalid recipient, got %v", err)
	}

	host, port, stop := startMockSMTPServer(t)
	defer stop()

	sender := NewSMTPSender(SMTPConfig{
		Enabled:     true,
		Host:        host,
		Port:        port,
		UseSTARTTLS: false,
		FromEmail:   "noreply@lappick.site",
		FromName:    "laPick\r\n",
		Timeout:     3 * time.Second,
	}, nil)

	err := sender.Send(context.Background(), Message{
		ToEmail:       "user@lappick.site",
		ToName:        "Omar",
		Subject:       "Test Subject\nInjected",
		PlainTextBody: "Hello plain",
		HTMLBody:      "<p>Hello html</p>",
	})
	if err != nil {
		t.Fatalf("expected Send over mock SMTP to succeed, got %v", err)
	}

	plainOnly := buildMIME("noreply@lappick.site", "user@lappick.site", "Sub", "Only plain", "")
	if !strings.Contains(string(plainOnly), "text/plain") {
		t.Fatalf("expected plain text MIME, got %s", string(plainOnly))
	}
	if got := formatAddress("", "a@b.com"); got != "a@b.com" {
		t.Fatalf("expected bare email, got %q", got)
	}
	if got := maskEmail("x@b.com"); got != "***" {
		t.Fatalf("expected '***', got %q", got)
	}
	if classifySMTPError("noop", nil) != nil {
		t.Fatalf("expected nil from classifySMTPError(nil)")
	}
	if err := noCfg.Send(context.Background(), Message{ToEmail: "a@b.com"}); !messaging.IsPermanent(err) {
		t.Fatalf("expected permanent err")
	}
	// Dial failure branch (unreachable port)
	unreachable := NewSMTPSender(SMTPConfig{
		Enabled:   true,
		Host:      "127.0.0.1",
		Port:      1,
		FromEmail: "noreply@lappick.site",
		Timeout:   200 * time.Millisecond,
	}, nil)
	if err := unreachable.Send(context.Background(), Message{ToEmail: "u@lappick.site", Subject: "Hi"}); err == nil {
		t.Fatalf("expected dial error")
	}
	// Port 0 / Timeout 0 defaults
	def := NewSMTPSender(SMTPConfig{}, nil)
	if def.cfg.Port != 587 || def.cfg.Timeout != 15*time.Second {
		t.Fatalf("expected default port 587 and 15s timeout")
	}
}
