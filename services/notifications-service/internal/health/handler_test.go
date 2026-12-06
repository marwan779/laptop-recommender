package health

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHealthAndReadyEndpoints(t *testing.T) {
	handler := NewMux("notifications-service")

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
