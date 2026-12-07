package config

import (
	"os"
	"strconv"
	"strings"
)

// Config holds runtime configuration for notifications-service.
type Config struct {
	ServiceName               string
	Environment               string
	Port                      string
	LogLevel                  string
	RedisURL                  string
	InboxProcessingTTLSeconds int
	InboxCompletedTTLSeconds  int
	RabbitMQURL               string
	RabbitMQExchange          string
	RabbitMQDLX               string
	RabbitMQPrefetch          int
	RabbitMQMaxRetries        int
	HandlerTimeoutSeconds     int
	PublicBaseURL             string
	EmailEnabled              bool
	SMTPHost                  string
	SMTPPort                  int
	SMTPUseSTARTTLS           bool
	SMTPUsername              string
	SMTPPassword              string
	EmailFrom                 string
	EmailFromName             string
	SlackEnabled              bool
	SlackWebhookURL           string
	SlackTimeoutSeconds       int
}

// Load reads service configuration from environment variables with safe defaults.
func Load() Config {
	return Config{
		ServiceName:               getEnv("SERVICE_NAME", "notifications-service"),
		Environment:               getEnv("ENVIRONMENT", "production"),
		Port:                      getEnv("PORT", "8080"),
		LogLevel:                  strings.ToLower(getEnv("LOG_LEVEL", "info")),
		RedisURL:                  strings.TrimSpace(os.Getenv("REDIS_URL")),
		InboxProcessingTTLSeconds: getEnvInt("INBOX_PROCESSING_TTL_SECONDS", 300),
		InboxCompletedTTLSeconds:  getEnvInt("INBOX_COMPLETED_TTL_SECONDS", 86400),
		RabbitMQURL:               strings.TrimSpace(os.Getenv("RABBITMQ_URL")),
		RabbitMQExchange:          getEnv("RABBITMQ_EXCHANGE_NAME", "laptop_events"),
		RabbitMQDLX:               getEnv("RABBITMQ_DLX_EXCHANGE_NAME", "laptop_events.dlx"),
		RabbitMQPrefetch:          getEnvInt("RABBITMQ_PREFETCH_COUNT", 10),
		RabbitMQMaxRetries:        getEnvInt("RABBITMQ_MAX_RETRIES", 5),
		HandlerTimeoutSeconds:     getEnvInt("NOTIFICATION_HANDLER_TIMEOUT_SECONDS", 30),
		PublicBaseURL:             getEnv("PUBLIC_BASE_URL", "https://lappick.site"),
		EmailEnabled:              getEnvBool("EMAIL_ENABLED", false),
		SMTPHost:                  getEnv("SMTP_HOST", "smtp.gmail.com"),
		SMTPPort:                  getEnvInt("SMTP_PORT", 587),
		SMTPUseSTARTTLS:           getEnvBool("SMTP_USE_STARTTLS", true),
		SMTPUsername:              strings.TrimSpace(os.Getenv("SMTP_USER")),
		SMTPPassword:              os.Getenv("SMTP_PASSWORD"),
		EmailFrom:                 getEnv("SMTP_FROM_EMAIL", ""),
		EmailFromName:             getEnv("SMTP_FROM_NAME", "laPick"),
		SlackEnabled:              getEnvBool("SLACK_NOTIFICATIONS_ENABLED", false),
		SlackWebhookURL:           strings.TrimSpace(os.Getenv("SLACK_WEBHOOK_URL")),
		SlackTimeoutSeconds:       getEnvInt("SLACK_TIMEOUT_SECONDS", 10),
	}
}

func getEnv(key, fallback string) string {
	if val := strings.TrimSpace(os.Getenv(key)); val != "" {
		return val
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	parsed, err := strconv.Atoi(raw)
	if err != nil || parsed <= 0 {
		return fallback
	}
	return parsed
}

func getEnvBool(key string, fallback bool) bool {
	raw := strings.TrimSpace(strings.ToLower(os.Getenv(key)))
	switch raw {
	case "true", "1", "yes":
		return true
	case "false", "0", "no":
		return false
	default:
		return fallback
	}
}
