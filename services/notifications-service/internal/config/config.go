package config

import (
	"os"
	"strings"
)

// Config holds runtime configuration for notifications-service.
type Config struct {
	ServiceName string
	Environment string
	Port        string
	LogLevel    string
}

// Load reads service configuration from environment variables with safe defaults.
func Load() Config {
	return Config{
		ServiceName: getEnv("SERVICE_NAME", "notifications-service"),
		Environment: getEnv("ENVIRONMENT", "production"),
		Port:        getEnv("PORT", "8080"),
		LogLevel:    strings.ToLower(getEnv("LOG_LEVEL", "info")),
	}
}

func getEnv(key, fallback string) string {
	if val := strings.TrimSpace(os.Getenv(key)); val != "" {
		return val
	}
	return fallback
}
