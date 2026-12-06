package main

import "os"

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
