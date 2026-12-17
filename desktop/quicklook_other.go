//go:build !windows && !(linux && gtk3)

package main

import "github.com/wailsapp/wails/v3/pkg/application"

type looks struct{}

var lookInterceptor func(uintptr, uint32, uintptr, uintptr) (uintptr, bool)

// followQuickLook leaves the quick look in the page, as on macOS, whose
// window keeps the frame people expect there.
func (s *shell) followQuickLook(*application.WebviewWindow, string) {}

func (s *shell) lookMessage(application.Window, string, *application.OriginInfo) {}
