package main

import (
	"os"
	"strings"
	"testing"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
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

type loadingWindow struct {
	loaded []func(*application.WindowEvent)
}

func (w *loadingWindow) OnWindowEvent(e events.WindowEventType, fn func(*application.WindowEvent)) func() {
	if e == events.Windows.WebViewNavigationCompleted {
		w.loaded = append(w.loaded, fn)
	}
	return func() {}
}

// Every window's WebView2 sets the placeholders again, the quick look's too,
// which opens after the main window.
func TestASecondWindowLeavesNoWebViewPlaceholdersBehind(t *testing.T) {
	var w loadingWindow
	dropPlaceholdersOnLoad(&w)
	t.Setenv("WEBVIEW2_USER_DATA_FOLDER", "")
	t.Setenv("WEBVIEW2_RELEASE_CHANNEL_PREFERENCE", "0")
	if len(w.loaded) != 1 {
		t.Fatalf("%d listeners for the page", len(w.loaded))
	}
	w.loaded[0](nil)
	for _, kv := range os.Environ() {
		if strings.HasPrefix(strings.ToUpper(kv), "WEBVIEW2_") {
			t.Errorf("a started program still gets %q", kv)
		}
	}
}
