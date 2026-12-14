package castleparcel

import (
	"crypto/rand"
	"encoding"
	"encoding/base64"
	"encoding/binary"
	"hash"
	"math/bits"

	"golang.org/x/crypto/argon2"
	"golang.org/x/crypto/blake2b"
	"golang.org/x/text/unicode/norm"
)

const (
	formatVersion    = 0x02
	modeLink         = 0x01
	modeLinkPassword = 0x02

	// Argon2id with libsodium's crypto_pwhash parameters, which always run
	// one lane. The mode byte fixes them.
	argonOps = 3
	argonMem = 64 << 20
)

// keys are the working keys of one share.
type keys struct {
	mode     byte
	header   []byte
	content  []byte
	verifier string
}

func newSecret() []byte {
	s := make([]byte, 32)
	rand.Read(s)
	return s
}

// encodeToken gives the #k= fragment of a share link.
func encodeToken(mode byte, secret []byte) string {
	return base64.RawURLEncoding.EncodeToString(append([]byte{formatVersion, mode}, secret...))
}

func deriveKeys(mode byte, secret []byte, password string) keys {
	return workingKeys(mode, rootKey(mode, secret, password))
}

// passwordSalt is a subkey of the link secret, so the server never holds
// anything to start guessing the password with.
func passwordSalt(secret []byte) []byte {
	return kdf(secret, 1, "CPv2salt", 16)
}

// rootKey binds the mode and the Argon2id parameters into R, so a token with
// a changed mode byte derives unrelated keys.
func rootKey(mode byte, secret []byte, password string) []byte {
	var ops, mem uint32
	var stretched []byte
	if mode == modeLinkPassword {
		ops, mem = argonOps, argonMem
		// A password typed on macOS arrives in NFD and has to match the same
		// password typed elsewhere.
		stretched = argon2.IDKey([]byte(norm.NFC.String(password)), passwordSalt(secret), ops, mem/1024, 1, 32)
	}
	msg := append([]byte("CastleParcel v2 root"), mode)
	msg = binary.BigEndian.AppendUint32(msg, ops)
	msg = binary.BigEndian.AppendUint32(msg, mem)
	msg = append(msg, stretched...)
	mac, _ := blake2b.New256(secret)
	mac.Write(msg)
	return mac.Sum(nil)
}

func workingKeys(mode byte, root []byte) keys {
	return keys{
		mode:     mode,
		header:   kdf(root, 1, "CPv2keys", 32),
		content:  kdf(root, 2, "CPv2keys", 32),
		verifier: base64.RawURLEncoding.EncodeToString(kdf(root, 3, "CPv2keys", 32)),
	}
}

// kdf is libsodium's crypto_kdf_derive_from_key: BLAKE2b keyed with key, the
// id as salt and ctx as personalization. x/crypto's BLAKE2b takes neither, so
// both are XORed into the chaining value of a marshaled fresh state, which is
// all BLAKE2b's parameter block does.
func kdf(key []byte, id uint64, ctx string, size int) []byte {
	d, _ := blake2b.New(size, nil)
	h, _ := d.(interface {
		hash.Hash
		encoding.BinaryMarshaler
		encoding.BinaryUnmarshaler
	})
	state, _ := h.MarshalBinary()
	chain := state[len("b2b") : len("b2b")+64]
	mix := func(word int, v uint64) {
		w := chain[8*word:]
		binary.BigEndian.PutUint64(w, binary.BigEndian.Uint64(w)^v)
	}
	mix(0, uint64(len(key))<<8)
	mix(4, id)
	mix(6, binary.LittleEndian.Uint64([]byte(ctx)))
	// The key, zero-padded, is the first and here only block, as in a keyed
	// hash of an empty message.
	block := state[len(state)-1-blake2b.BlockSize:]
	copy(block, key)
	block[blake2b.BlockSize] = blake2b.BlockSize
	_ = h.UnmarshalBinary(state)
	return h.Sum(nil)
}

// padme is Padmé padding (Nikitin et al., PETS 2019): it keeps the top bits of
// a length, so the padded length leaks O(log log n) bits.
func padme(n int64) int64 {
	if n < 2 {
		return n
	}
	e := bits.Len64(uint64(n)) - 1
	s := bits.Len64(uint64(e))
	step := int64(1) << (e - s)
	return (n + step - 1) / step * step
}
