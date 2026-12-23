package remotes

import (
	"regexp"
	"strings"
)

var (
	optionName = regexp.MustCompile(`^[a-z0-9_]+$`)
	// inlineCommand matches a remote written out in a value, such as
	// :sftp,ssh=cmd: in an alias. Quoting only doubles quotes, so it also
	// matches one nested in another.
	inlineCommand = regexp.MustCompile(`(?i),((ssh|bearer_token_command)[=,:]|(global|override)\.)`)
	// reference is %(key)s, which rclone replaces with another parameter
	// when it reads its config, so it can hide an inline command.
	reference = regexp.MustCompile(`%\([^)]+\)s`)
)

// startsProgram reports whether a parameter could make rclone run a program
// on this server. Only plain option names pass, because global. and override.
// keys reach rclone's own settings and rclone.conf drops quotes around a key.
func startsProgram(key, value string) bool {
	return key == "ssh" || key == "bearer_token_command" || !optionName.MatchString(key) ||
		inlineCommand.MatchString(value) || reference.MatchString(value)
}

// paramKey is a key as rclone.conf gets it.
func paramKey(k string) string { return strings.ToLower(strings.TrimSpace(k)) }
