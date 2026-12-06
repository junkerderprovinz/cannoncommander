package main

import (
	"os"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// webViewPlaceholders are the values Wails sets before it creates a WebView2,
// to keep settings of the user and the registry away from the window. WebView2
// only checks that a variable exists, so a program the app starts would
// inherit an empty browser and data folder, which stops Office add-ins.
var webViewPlaceholders = map[string]string{
	"WEBVIEW2_PIPE_FOR_SCRIPT_DEBUGGER":     "",
	"WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS": "",
	"WEBVIEW2_RELEASE_CHANNEL_PREFERENCE":   "0",
	"WEBVIEW2_BROWSER_EXECUTABLE_FOLDER":    "",
	"WEBVIEW2_USER_DATA_FOLDER":             "",
}

// dropWebViewPlaceholders takes those values out of the environment again once
// the window's WebView2 runs.
func dropWebViewPlaceholders() {
	for name, placeholder := range webViewPlaceholders {
		if v, ok := os.LookupEnv(name); ok && v == placeholder {
			os.Unsetenv(name)
		}
	}
}

// dropPlaceholdersOnLoad drops them once w's page has loaded. Every window
// needs it, since each window's WebView2 sets them again.
func dropPlaceholdersOnLoad(w interface {
	OnWindowEvent(events.WindowEventType, func(*application.WindowEvent)) func()
}) {
	w.OnWindowEvent(events.Windows.WebViewNavigationCompleted, func(*application.WindowEvent) { dropWebViewPlaceholders() })
}
