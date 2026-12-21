package settings

import (
	"fmt"

	"github.com/gtsteffaniak/go-logger/logger"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/logring"
)

// LogLevels maps the level the app settings offer to the levels the logger
// writes.
var LogLevels = map[string]string{
	"error": "error",
	"info":  "info|warning|error",
	"debug": "debug|info|warning|error",
}

// SetLogLevel rebuilds the loggers of every configured output with the
// given level, one of the keys of LogLevels.
func SetLogLevel(level string) error {
	levels, ok := LogLevels[level]
	if !ok {
		return fmt.Errorf("unknown log level %q", level)
	}
	if isGoTest() {
		return nil
	}
	outputs := Config.Server.Logging
	if len(outputs) == 0 {
		outputs = []LogConfig{{Output: "stdout"}}
	}
	logger.DisableCompatibilityMode()
	for _, cfg := range outputs {
		pattern := cfg.ApiFilter
		if pattern == "" {
			pattern = "^/health|^/favicon.ico|^/static|^/public/static"
		}
		err := logger.EnableCompatibilityMode(logger.JsonConfig{
			Levels:         levels,
			ApiLevels:      cfg.ApiLevels,
			Output:         cfg.Output,
			Utc:            cfg.Utc,
			NoColors:       cfg.NoColors,
			Json:           cfg.Json,
			ApiPathExclude: pattern,
		})
		if err != nil {
			return err
		}
	}
	return keepInRing(outputs[0], levels)
}

// keepInRing adds a plain text output that feeds logring.Default, the log
// the diagnostics report carries.
func keepInRing(like LogConfig, levels string) error {
	pattern := like.ApiFilter
	if pattern == "" {
		pattern = "^/health|^/favicon.ico|^/static|^/public/static"
	}
	return logring.Default.Open(func() error {
		return logger.EnableCompatibilityMode(logger.JsonConfig{
			Levels:         levels,
			ApiLevels:      like.ApiLevels,
			Output:         "stdout",
			Utc:            like.Utc,
			NoColors:       true,
			ApiPathExclude: pattern,
		})
	})
}
