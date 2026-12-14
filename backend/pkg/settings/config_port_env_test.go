package settings

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func writePortConfig(t *testing.T) string {
	t.Helper()
	configFile := filepath.Join(t.TempDir(), "config.yaml")
	content := []byte("server:\n  sources:\n    - path: \".\"\nhttp:\n  port: 8080\n")
	if err := os.WriteFile(configFile, content, 0644); err != nil {
		t.Fatalf("failed to write test config: %v", err)
	}
	return configFile
}

func TestPortFromEnvOverridesConfigFile(t *testing.T) {
	configFile := writePortConfig(t)
	t.Setenv("CC_PORT", "30051")
	if err := loadConfigWithDefaults(configFile, true); err != nil {
		t.Fatalf("error loading config file: %v", err)
	}
	if Config.Http.Port != 30051 {
		t.Errorf("Http.Port = %d, want 30051", Config.Http.Port)
	}
}

func TestPortFromConfigFileWithoutEnv(t *testing.T) {
	configFile := writePortConfig(t)
	if err := loadConfigWithDefaults(configFile, true); err != nil {
		t.Fatalf("error loading config file: %v", err)
	}
	if Config.Http.Port != 8080 {
		t.Errorf("Http.Port = %d, want 8080", Config.Http.Port)
	}
}

func TestEmptyPortFromEnvKeepsConfigFile(t *testing.T) {
	configFile := writePortConfig(t)
	t.Setenv("CC_PORT", "")
	if err := loadConfigWithDefaults(configFile, true); err != nil {
		t.Fatalf("error loading config file: %v", err)
	}
	if Config.Http.Port != 8080 {
		t.Errorf("Http.Port = %d, want 8080", Config.Http.Port)
	}
}

func TestInvalidPortFromEnvStopsStartup(t *testing.T) {
	for _, value := range []string{"abc", "0", "65536", "-1", "80x"} {
		t.Run(value, func(t *testing.T) {
			configFile := writePortConfig(t)
			t.Setenv("CC_PORT", value)
			err := loadConfigWithDefaults(configFile, true)
			if err == nil {
				t.Fatalf("CC_PORT=%q loaded without error, port %d", value, Config.Http.Port)
			}
			if !strings.Contains(err.Error(), "CC_PORT") {
				t.Errorf("error %q does not name CC_PORT", err)
			}
		})
	}
}
