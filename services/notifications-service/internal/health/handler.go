// test release
package health

import (
	"context"
	"encoding/json"
	"net/http"
	"time"
)

// ReadinessChecker is implemented by infrastructure dependencies (Redis, RabbitMQ).
type ReadinessChecker interface {
	Ping(ctx context.Context) error
}

type response struct {
	Status  string `json:"status"`
	Service string `json:"service"`
}

// NewMux returns an HTTP handler with /health and /ready endpoints.
// /ready verifies all non-nil ReadinessCheckers within a bounded timeout.
func NewMux(serviceName string, checkers ...ReadinessChecker) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, response{
			Status:  "healthy",
			Service: serviceName,
		})
	})
	mux.HandleFunc("GET /ready", func(w http.ResponseWriter, r *http.Request) {
		pingCtx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		for _, checker := range checkers {
			if checker == nil {
				continue
			}
			if err := checker.Ping(pingCtx); err != nil {
				writeJSON(w, http.StatusServiceUnavailable, response{
					Status:  "unready",
					Service: serviceName,
				})
				return
			}
		}
		writeJSON(w, http.StatusOK, response{
			Status:  "ready",
			Service: serviceName,
		})
	})
	return mux
}

func writeJSON(w http.ResponseWriter, statusCode int, payload response) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(statusCode)
	_ = json.NewEncoder(w).Encode(payload)
}
