package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"

	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/cache"
	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/config"
	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/email"
	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/health"
	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/messaging"
	"github.com/marwan779/laptop-recommender/services/notifications-service/internal/slack"
)

func main() {
	cfg := config.Load()

	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: parseLogLevel(cfg.LogLevel),
	}))
	slog.SetDefault(logger)

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	if code := run(ctx, cfg, logger); code != 0 {
		os.Exit(code)
	}
}

func run(ctx context.Context, cfg config.Config, logger *slog.Logger) int {
	var cacheProvider cache.Provider
	if cfg.RedisURL != "" {
		redisProvider, err := cache.NewRedisProvider(cfg.RedisURL)
		if err != nil {
			logger.Error("failed to initialize redis cache provider", "error", err)
			return 1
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

	inbox := cache.NewInboxDeduplicator(
		cacheProvider,
		time.Duration(cfg.InboxProcessingTTLSeconds)*time.Second,
		time.Duration(cfg.InboxCompletedTTLSeconds)*time.Second,
	)

	smtpSender := email.NewSMTPSender(email.SMTPConfig{
		Enabled:     cfg.EmailEnabled,
		Host:        cfg.SMTPHost,
		Port:        cfg.SMTPPort,
		UseSTARTTLS: cfg.SMTPUseSTARTTLS,
		Username:    cfg.SMTPUsername,
		Password:    cfg.SMTPPassword,
		FromEmail:   cfg.EmailFrom,
		FromName:    cfg.EmailFromName,
	}, logger)
	emailRenderer := email.NewTemplateRenderer(cfg.PublicBaseURL)
	slackNotifier := slack.NewWebhookNotifier(slack.WebhookConfig{
		Enabled:    cfg.SlackEnabled,
		WebhookURL: cfg.SlackWebhookURL,
		Timeout:    time.Duration(cfg.SlackTimeoutSeconds) * time.Second,
	}, logger, nil)

	dispatcher := messaging.NewDispatcherWithConfig(inbox, cfg.RabbitMQMaxRetries, logger)
	dispatcher.Register(messaging.RoutingKeySlackSend, slack.NewHandler(slackNotifier, logger))
	dispatcher.Register(messaging.RoutingKeyEmailSend, email.NewHandler(smtpSender, emailRenderer, logger))

	var brokerConsumer messaging.Consumer
	checkers := []health.ReadinessChecker{cacheProvider}
	if cfg.RabbitMQURL != "" {
		consumer := messaging.NewRabbitMQConsumer(messaging.RabbitMQConfig{
			URL:            cfg.RabbitMQURL,
			ExchangeName:   cfg.RabbitMQExchange,
			DLXName:        cfg.RabbitMQDLX,
			PrefetchCount:  cfg.RabbitMQPrefetch,
			HandlerTimeout: time.Duration(cfg.HandlerTimeoutSeconds) * time.Second,
		}, dispatcher, logger)
		brokerConsumer = consumer
		checkers = append(checkers, consumer)
	} else {
		logger.Warn("RABBITMQ_URL not set; broker consumer disabled")
	}

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           health.NewMux(cfg.ServiceName, checkers...),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	runCtx, cancelRun := context.WithCancel(ctx)
	defer cancelRun()

	var wg sync.WaitGroup
	if brokerConsumer != nil {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if err := brokerConsumer.Start(runCtx); err != nil {
				logger.Error("rabbitmq consumer stopped with error", "error", err)
			}
		}()
	}

	go func() {
		logger.Info("starting notifications-service", "port", cfg.Port, "environment", cfg.Environment)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("http server error", "error", err)
			cancelRun()
		}
	}()

	<-runCtx.Done()
	logger.Info("shutting down notifications-service")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		logger.Error("graceful http shutdown failed", "error", err)
	}

	wg.Wait()
	if brokerConsumer != nil {
		if err := brokerConsumer.Close(); err != nil {
			logger.Warn("error closing rabbitmq consumer", "error", err)
		}
	}
	return 0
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
