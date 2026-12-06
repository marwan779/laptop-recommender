package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/cache"
	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/config"
	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/health"
)

func main() {
	cfg := config.Load()

	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: parseLogLevel(cfg.LogLevel),
	}))
	slog.SetDefault(logger)

	var cacheProvider cache.Provider
	if cfg.RedisURL != "" {
		redisProvider, err := cache.NewRedisProvider(cfg.RedisURL)
		if err != nil {
			logger.Error("failed to initialize redis cache provider", "error", err)
			os.Exit(1)
		}
		cacheProvider = redisProvider
		logger.Info("initialized redis cache provider")
	} else {
		cacheProvider = cache.NewMemoryProvider()
		logger.Warn("REDIS_URL not set; using in-memory cache provider (not shared across replicas)")
	}
	defer func() {
		if err := cacheProvider.Close(); err != nil {
			logger.Warn("error closing cache provider", "error", err)
		}
	}()

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           health.NewMux(cfg.ServiceName, cacheProvider),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	go func() {
		logger.Info("starting notifications-service", "port", cfg.Port, "environment", cfg.Environment)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("http server error", "error", err)
			stop()
		}
	}()

	<-ctx.Done()
	logger.Info("shutting down notifications-service")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		logger.Error("graceful shutdown failed", "error", err)
	}
}

func parseLogLevel(level string) slog.Level {
	switch level {
	case "debug":
		return slog.LevelDebug
	case "warn", "warning":
		return slog.LevelWarn
	case "error":
		return slog.LevelError
	default:
		return slog.LevelInfo
	}
}
