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
