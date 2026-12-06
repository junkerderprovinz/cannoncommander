//go:build !windows

package ccfs

// remoteRoot reports whether root lies on a network drive. Only Windows tells
// that cheaply, so elsewhere every source is searched.
var remoteRoot = func(string) bool { return false }
