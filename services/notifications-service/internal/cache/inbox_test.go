package cache

import (
	"context"
	"errors"
	"testing"
	"time"
)

type failingProvider struct{}

func (f failingProvider) Get(context.Context, string) (string, error) {
	return "", errors.New("redis connection refused")
}
func (f failingProvider) Set(context.Context, string, string, time.Duration) error {
	return errors.New("redis connection refused")
}
func (f failingProvider) SetNX(context.Context, string, string, time.Duration) (bool, error) {
	return false, errors.New("redis connection refused")
}
func (f failingProvider) Delete(context.Context, string) error {
	return errors.New("redis connection refused")
}
func (f failingProvider) Ping(context.Context) error {
	return errors.New("redis connection refused")
}
func (f failingProvider) Close() error { return nil }

func TestInboxDeduplicator_Lifecycle(t *testing.T) {
	ctx := context.Background()
	mem := NewMemoryProvider()
	inbox := NewInboxDeduplicator(mem, 5*time.Minute, 24*time.Hour)

	res, err := inbox.Claim(ctx, "evt-123")
	if err != nil || res != ClaimAcquired {
		t.Fatalf("expected ClaimAcquired, got res=%v err=%v", res, err)
	}

	res, err = inbox.Claim(ctx, "evt-123")
	if err != nil || res != ClaimInFlightElsewhere {
		t.Fatalf("expected ClaimInFlightElsewhere, got res=%v err=%v", res, err)
	}

	if err := inbox.MarkCompleted(ctx, "evt-123"); err != nil {
		t.Fatalf("MarkCompleted failed: %v", err)
	}

	res, err = inbox.Claim(ctx, "evt-123")
	if err != nil || res != ClaimDuplicateCompleted {
		t.Fatalf("expected ClaimDuplicateCompleted, got res=%v err=%v", res, err)
	}

	if err := inbox.Release(ctx, "evt-123"); err != nil {
		t.Fatalf("Release failed: %v", err)
	}

	res, err = inbox.Claim(ctx, "evt-123")
	if err != nil || res != ClaimAcquired {
		t.Fatalf("expected ClaimAcquired after Release, got res=%v err=%v", res, err)
	}
}

func TestInboxDeduplicator_FailsClosedWhenCacheUnavailable(t *testing.T) {
	inbox := NewInboxDeduplicator(failingProvider{}, 5*time.Minute, 24*time.Hour)

	if _, err := inbox.Claim(context.Background(), "evt-down"); err == nil {
		t.Fatal("expected error when cache is unreachable so consumer fails closed")
	}
}
