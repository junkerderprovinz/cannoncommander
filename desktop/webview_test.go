package main

import (
	"os"
	"strings"
	"testing"
)

// os.Environ reads the process environment block on Windows, the one every
// program the app starts inherits, ShellExecute included.
func TestProgramsStartedAfterTheWindowDoNotInheritWebViewPlaceholders(t *testing.T) {
	for _, name := range []string{
		"WEBVIEW2_PIPE_FOR_SCRIPT_DEBUGGER", "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
		"WEBVIEW2_BROWSER_EXECUTABLE_FOLDER", "WEBVIEW2_USER_DATA_FOLDER",
	} {
		t.Setenv(name, "")
	}
	t.Setenv("WEBVIEW2_RELEASE_CHANNEL_PREFERENCE", "0")

	dropWebViewPlaceholders()

	for _, kv := range os.Environ() {
		if strings.HasPrefix(strings.ToUpper(kv), "WEBVIEW2_") {
			t.Errorf("a started program still gets %q", kv)
		}
	}
}
