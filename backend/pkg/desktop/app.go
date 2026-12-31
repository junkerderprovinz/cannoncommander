// Package desktop is where the desktop app plugs into the server it runs in
// its own process. Built without the desktop tag, as the container's server
// is, it keeps only the answers a server on its own gives.
package desktop

// App is what the desktop app offers the server.
type App interface {
	// AutoUpdate reports whether the app may put a newer release in place by
	// itself, and SetAutoUpdate changes that.
	AutoUpdate() bool
	SetAutoUpdate(on bool) error
	// UpdateReady is the version waiting for the next start, or "".
	UpdateReady() string
	// Restart ends the app and starts it again.
	Restart()
}

// Updates is what a desktop app offers that fetches and puts in place its
// next version when asked, as the Info page's Update now does. The server
// finds it on Current.
type Updates interface {
	UpdateState() UpdateState
	// UpdateNow starts the update and returns at once. It returns
	// errors.ErrUnsupported where the app does not replace itself, as a
	// Flatpak.
	UpdateNow() error
}

// UpdateState is how an update someone asked for goes.
type UpdateState struct {
	Running bool `json:"running"`
	// Fraction is how much of the download has come, or -1 while the app
	// cannot see it, as when the scheduled task updates the copy installed
	// for all users.
	Fraction float64 `json:"fraction"`
	// Ready is the version waiting for the next start.
	Ready string `json:"ready,omitempty"`
	// Failed says why the last request put no new version in place: noTask
	// or denied where the scheduled task could not be started, nothingNewer,
	// unsigned where nobody vouched for the new release, or failed for
	// anything else.
	Failed string `json:"failed,omitempty"`
}
