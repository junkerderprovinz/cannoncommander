package system

import (
	"bytes"
	"compress/gzip"
	"encoding/binary"
	"errors"
	"io"
)

// readProfile reads the samples of a gzipped pprof profile, as
// runtime/pprof writes it, into stacks of function names and the value of
// the sample type typ. It reads only the fields the top list needs, which
// keeps the report free of a profile library.
func readProfile(raw []byte, typ string) ([]profileSample, error) {
	zr, err := gzip.NewReader(bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	data, err := io.ReadAll(zr)
	if err != nil {
		return nil, err
	}

	type sample struct {
		locations []uint64
		values    []int64
	}
	var (
		strs      []string
		types     []int64
		samples   []sample
		functions = map[uint64]int64{}
		locations = map[uint64][]uint64{}
	)
	err = eachField(data, func(field int, wire int, v uint64, b []byte) error {
		switch field {
		case 1:
			return eachField(b, func(f, _ int, v uint64, _ []byte) error {
				if f == 1 {
					types = append(types, int64(v))
				}
				return nil
			})
		case 2:
			var s sample
			err := eachField(b, func(f, w int, v uint64, b []byte) error {
				var bad error
				switch f {
				case 1:
					s.locations, bad = appendVarints(s.locations, w, v, b)
				case 2:
					var vals []uint64
					vals, bad = appendVarints(nil, w, v, b)
					for _, x := range vals {
						s.values = append(s.values, int64(x))
					}
				}
				return bad
			})
			samples = append(samples, s)
			return err
		case 4:
			var id uint64
			var fns []uint64
			err := eachField(b, func(f, _ int, v uint64, b []byte) error {
				switch f {
				case 1:
					id = v
				case 4:
					return eachField(b, func(f, _ int, v uint64, _ []byte) error {
						if f == 1 {
							fns = append(fns, v)
						}
						return nil
					})
				}
				return nil
			})
			locations[id] = fns
			return err
		case 5:
			var id uint64
			var name int64
			err := eachField(b, func(f, _ int, v uint64, _ []byte) error {
				switch f {
				case 1:
					id = v
				case 2:
					name = int64(v)
				}
				return nil
			})
			functions[id] = name
			return err
		case 6:
			strs = append(strs, string(b))
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	index := len(types) - 1
	for i, t := range types {
		if t >= 0 && int(t) < len(strs) && strs[t] == typ {
			index = i
		}
	}
	out := make([]profileSample, 0, len(samples))
	for _, s := range samples {
		if index < 0 || index >= len(s.values) {
			continue
		}
		var stack []string
		for _, loc := range s.locations {
			for _, fn := range locations[loc] {
				if name, ok := functions[fn]; ok && name >= 0 && int(name) < len(strs) {
					stack = append(stack, strs[name])
				}
			}
		}
		out = append(out, profileSample{stack: stack, nanos: s.values[index]})
	}
	return out, nil
}

var errBadProfile = errors.New("the profile is not a pprof file")

// eachField walks the fields of one protobuf message. A varint arrives in
// v, a length-delimited field in b.
func eachField(data []byte, fn func(field, wire int, v uint64, b []byte) error) error {
	for len(data) > 0 {
		key, n := binary.Uvarint(data)
		if n <= 0 {
			return errBadProfile
		}
		data = data[n:]
		field, wire := int(key>>3), int(key&7)
		var v uint64
		var b []byte
		switch wire {
		case 0:
			v, n = binary.Uvarint(data)
			if n <= 0 {
				return errBadProfile
			}
			data = data[n:]
		case 1:
			if len(data) < 8 {
				return errBadProfile
			}
			data = data[8:]
		case 2:
			l, n := binary.Uvarint(data)
			if n <= 0 || uint64(len(data)-n) < l {
				return errBadProfile
			}
			b, data = data[n:n+int(l)], data[n+int(l):]
		case 5:
			if len(data) < 4 {
				return errBadProfile
			}
			data = data[4:]
		default:
			return errBadProfile
		}
		if err := fn(field, wire, v, b); err != nil {
			return err
		}
	}
	return nil
}

// appendVarints adds a repeated integer field to out, whether it came
// packed or one value at a time.
func appendVarints(out []uint64, wire int, v uint64, b []byte) ([]uint64, error) {
	if wire == 0 {
		return append(out, v), nil
	}
	for len(b) > 0 {
		x, n := binary.Uvarint(b)
		if n <= 0 {
			return out, errBadProfile
		}
		out = append(out, x)
		b = b[n:]
	}
	return out, nil
}
