package cache

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestMemoryProvider_SetGetSetNXAndExpiry(t *testing.T) {
	now := time.Date(2026, 12, 6, 12, 0, 0, 0, time.UTC)
	p := NewMemoryProvider()
	p.nowFunc = func() time.Time { return now }

	ctx := context.Background()

	if _, err := p.Get(ctx, "missing"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}

	ok, err := p.SetNX(ctx, "k1", "v1", 10*time.Second)
	if err != nil || !ok {
		t.Fatalf("expected first SetNX to succeed, ok=%v err=%v", ok, err)
	}

	ok, err = p.SetNX(ctx, "k1", "v2", 10*time.Second)
	if err != nil || ok {
		t.Fatalf("expected duplicate SetNX to return false, ok=%v err=%v", ok, err)
	}

	val, err := p.Get(ctx, "k1")
	if err != nil || val != "v1" {
		t.Fatalf("expected v1, got val=%q err=%v", val, err)
	}

	now = now.Add(11 * time.Second)
	if _, err := p.Get(ctx, "k1"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("expected ErrNotFound after TTL, got %v", err)
	}

	ok, err = p.SetNX(ctx, "k1", "v3", 10*time.Second)
	if err != nil || !ok {
		t.Fatalf("expected SetNX after expiry to succeed, ok=%v err=%v", ok, err)
	}
}
