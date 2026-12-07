package ffmpeg

import (
	"bytes"
	"encoding/binary"
	"testing"
)

func pcm(samples ...int16) *bytes.Reader {
	var b bytes.Buffer
	for _, s := range samples {
		_ = binary.Write(&b, binary.LittleEndian, s)
	}
	return bytes.NewReader(b.Bytes())
}

func TestPeaksTakeTheLoudestSampleOfEachStretch(t *testing.T) {
	got, err := peaksOf(pcm(100, -400, 50, 0, 0, 0, 0, 0, 800, -200, 0, 0), 3, 2)
	if err != nil {
		t.Fatal(err)
	}
	want := []float64{0.5, 0, 1}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("peaks %v, want %v", got, want)
		}
	}
}

func TestPeaksOfSilenceAreAllZero(t *testing.T) {
	got, err := peaksOf(pcm(0, 0, 0, 0), 2, 1)
	if err != nil || len(got) != 2 || got[0] != 0 || got[1] != 0 {
		t.Fatalf("peaks %v, %v", got, err)
	}
}

func TestASongWithoutSoundHasNoPeaks(t *testing.T) {
	if _, err := peaksOf(pcm(), 4, 2); err == nil {
		t.Fatal("no error for an empty track")
	}
}
