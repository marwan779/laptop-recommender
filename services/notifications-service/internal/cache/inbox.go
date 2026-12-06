package cache

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
)

const (
	inboxKeyPrefix       = "notifications:inbox:"
	inboxStatusProcess   = "PROCESSING"
	inboxStatusCompleted = "COMPLETED"
)

// ClaimResult describes the outcome of attempting to claim a broker message.
type ClaimResult int

const (
	// ClaimAcquired indicates this worker owns the message and should process it.
	ClaimAcquired ClaimResult = iota
	// ClaimDuplicateCompleted indicates the message was already processed earlier.
	ClaimDuplicateCompleted
	// ClaimInFlightElsewhere indicates another worker currently holds an active lease.
	ClaimInFlightElsewhere
)

// InboxDeduplicator enforces at-most-once side effects on top of at-least-once
// broker deliveries using a fail-closed cache Provider.
type InboxDeduplicator struct {
	provider     Provider
	processingTT time.Duration
	completedTTL time.Duration
}

// NewInboxDeduplicator constructs an InboxDeduplicator with bounded lease and
// deduplication retention TTLs.
func NewInboxDeduplicator(
	provider Provider,
	processingTTL time.Duration,
	completedTTL time.Duration,
) *InboxDeduplicator {
	if processingTTL <= 0 {
		processingTTL = 5 * time.Minute
	}
	if completedTTL <= 0 {
		completedTTL = 24 * time.Hour
	}
	return &InboxDeduplicator{
		provider:     provider,
		processingTT: processingTTL,
		completedTTL: completedTTL,
	}
}

// Claim atomically attempts to claim eventID. If the cache is unreachable, it
// returns an error so the caller fails closed (requeues rather than duplicating).
func (d *InboxDeduplicator) Claim(ctx context.Context, eventID string) (ClaimResult, error) {
	id := strings.TrimSpace(eventID)
	if id == "" {
		return ClaimAcquired, errors.New("inbox: event_id is required")
	}

	key := inboxKeyPrefix + id
	acquired, err := d.provider.SetNX(ctx, key, inboxStatusProcess, d.processingTT)
	if err != nil {
		return ClaimAcquired, fmt.Errorf("inbox claim failed: %w", err)
	}
	if acquired {
		return ClaimAcquired, nil
	}

	status, err := d.provider.Get(ctx, key)
	if err != nil {
		if errors.Is(err, ErrNotFound) {
			// Lease expired right between SetNX and Get; let caller retry cleanly.
			return ClaimInFlightElsewhere, nil
		}
		return ClaimAcquired, fmt.Errorf("inbox status check failed: %w", err)
	}

	if status == inboxStatusCompleted {
		return ClaimDuplicateCompleted, nil
	}
	return ClaimInFlightElsewhere, nil
}

// MarkCompleted transitions a claimed message to COMPLETED for completedTTL.
func (d *InboxDeduplicator) MarkCompleted(ctx context.Context, eventID string) error {
	id := strings.TrimSpace(eventID)
	if id == "" {
		return errors.New("inbox: event_id is required")
	}
	return d.provider.Set(ctx, inboxKeyPrefix+id, inboxStatusCompleted, d.completedTTL)
}

// Release deletes an in-flight claim after a transient failure so a retry can proceed.
func (d *InboxDeduplicator) Release(ctx context.Context, eventID string) error {
	id := strings.TrimSpace(eventID)
	if id == "" {
		return nil
	}
	return d.provider.Delete(ctx, inboxKeyPrefix+id)
}
