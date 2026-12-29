//go:build !desktop

package jobs

import "context"

// AsAdmin refuses every operation: a server has no person at its screen to
// give the rights.
func AsAdmin(_ context.Context, ops ...AdminOp) []error {
	errs := make([]error, len(ops))
	for i := range errs {
		errs[i] = errNotElevatable
	}
	return errs
}
