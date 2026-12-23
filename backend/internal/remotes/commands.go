package remotes

import (
	"regexp"
	"slices"
	"strings"
)

// programOptions are the options that make rclone start a program. The AWS
// credentials file counts, because it can name a credential_process.
const programOptions = `(ssh|bearer_token_command|shared_credentials_file)`

var (
	programOption = regexp.MustCompile(`^` + programOptions + `$`)
	optionName    = regexp.MustCompile(`^[a-z0-9_]+$`)
	// inlineProgram matches a remote written out in a value, such as
	// :sftp,ssh=cmd: in an alias. Quoting only doubles quotes, so it also
	// matches one nested in another.
	inlineProgram = regexp.MustCompile(`(?i),(` + programOptions + `[=,:]|(global|override)\.)`)
	// reference is %(key)s, which rclone replaces with another parameter
	// when it reads its config, so it can hide an inline remote.
	reference = regexp.MustCompile(`%\([^)]+\)s`)
)

// startsProgram reports whether a parameter could make rclone run a program
// on this server. Only plain option names pass, because global. and override.
// keys reach rclone's own settings and rclone.conf drops quotes around a key.
func startsProgram(key, value string) bool {
	return programOption.MatchString(key) || !optionName.MatchString(key) ||
		inlineProgram.MatchString(value) || reference.MatchString(value)
}

// startedBy names the options in params that can make rclone start a program,
// also where a remote written out in a value holds them.
func startedBy(params map[string]string) []string {
	var out []string
	for k, v := range params {
		if v == "" || !startsProgram(k, v) {
			continue
		}
		if inline := inlineProgram.FindStringSubmatch(v); inline != nil && inline[2] != "" {
			k = strings.ToLower(inline[2])
		}
		out = append(out, k)
	}
	slices.Sort(out)
	return slices.Compact(out)
}

// paramKey is a key as rclone.conf gets it.
func paramKey(k string) string { return strings.ToLower(strings.TrimSpace(k)) }
