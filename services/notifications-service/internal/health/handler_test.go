package health

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/cache"
)

type unhealthyCache struct{}

func (u unhealthyCache) Get(context.Context, string) (string, error) { return "", nil }
func (u unhealthyCache) Set(context.Context, string, string, time.Duration) error {
	return nil
}
func (u unhealthyCache) SetNX(context.Context, string, string, time.Duration) (bool, error) {
	return false, nil
}
func (u unhealthyCache) Delete(context.Context, string) error { return nil }
func (u unhealthyCache) Ping(context.Context) error           { return errors.New("redis down") }
func (u unhealthyCache) Close() error                         { return nil }

func TestHealthAndReadyEndpoints(t *testing.T) {
	handler := NewMux("notifications-service", cache.NewMemoryProvider())

	for _, tc := range []struct {
		path           string
		expectedStatus string
	}{
		{path: "/health", expectedStatus: "healthy"},
		{path: "/ready", expectedStatus: "ready"},
	} {
		req := httptest.NewRequest(http.MethodGet, tc.path, nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("%s returned status %d, expected 200", tc.path, rec.Code)
		}

		var body response
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("failed to decode %s response: %v", tc.path, err)
		}
		if body.Status != tc.expectedStatus {
			t.Fatalf("%s returned status=%q, expected %q", tc.path, body.Status, tc.expectedStatus)
		}
	}
}

func TestReadyReturns503WhenCacheUnhealthy(t *testing.T) {
	handler := NewMux("notifications-service", unhealthyCache{})

	req := httptest.NewRequest(http.MethodGet, "/ready", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 when cache ping fails, got %d", rec.Code)
	}
}
