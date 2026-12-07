package main

import (
	"context"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/config"
)

func TestParseLogLevel(t *testing.T) {
	if parseLogLevel("debug") != slog.LevelDebug {
		t.Fatalf("expected debug")
	}
	if parseLogLevel("warn") != slog.LevelWarn || parseLogLevel("warning") != slog.LevelWarn {
		t.Fatalf("expected warn")
	}
	if parseLogLevel("error") != slog.LevelError {
		t.Fatalf("expected error")
	}
	if parseLogLevel("info") != slog.LevelInfo || parseLogLevel("unknown") != slog.LevelInfo {
		t.Fatalf("expected info")
	}
}

func TestRun_InvalidRedisAndGracefulShutdown(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))

	badCfg := config.Config{RedisURL: "://invalid-url"}
	if code := run(context.Background(), badCfg, logger); code != 1 {
		t.Fatalf("expected exit code 1 for invalid redis url, got %d", code)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()

	okCfg := config.Config{
		ServiceName:               "notifications-test",
		Environment:               "test",
		Port:                      "0",
		InboxProcessingTTLSeconds: 60,
		InboxCompletedTTLSeconds:  120,
		RabbitMQMaxRetries:        3,
		HandlerTimeoutSeconds:     5,
		SlackTimeoutSeconds:       5,
		PublicBaseURL:             "https://lappick.site",
	}
	if code := run(ctx, okCfg, logger); code != 0 {
		t.Fatalf("expected exit code 0 on graceful shutdown, got %d", code)
	}

	ctx2, cancel2 := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel2()
	wiredCfg := okCfg
	wiredCfg.RedisURL = "redis://127.0.0.1:6379/0"
	wiredCfg.RabbitMQURL = "amqp://guest:guest@127.0.0.1:5672/"
	if code := run(ctx2, wiredCfg, logger); code != 0 {
		t.Fatalf("expected exit code 0 with wired providers, got %d", code)
	}
}
