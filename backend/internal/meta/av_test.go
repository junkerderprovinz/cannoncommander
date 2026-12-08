package meta

import (
	"encoding/json"
	"testing"
)

func probed(t *testing.T, raw string) Values {
	t.Helper()
	var p probe
	if err := json.Unmarshal([]byte(raw), &p); err != nil {
		t.Fatal(err)
	}
	rec := Record{}
	fillAV(&p, rec)
	return Values(rec)
}

func TestLosslessAudioTellsItsBitDepth(t *testing.T) {
	expect(t, probed(t, `{"streams":[{"codec_type":"audio","codec_name":"flac","sample_rate":"96000","channels":2,"bits_per_raw_sample":"24"}],"format":{}}`),
		Values{"bitdepth": "24 Bit"})
	expect(t, probed(t, `{"streams":[{"codec_type":"audio","codec_name":"pcm_s16le","sample_rate":"44100","channels":2,"bits_per_sample":16}],"format":{}}`),
		Values{"bitdepth": "16 Bit"})
	if got := probed(t, `{"streams":[{"codec_type":"audio","codec_name":"mp3","sample_rate":"44100","channels":2,"bits_per_sample":0}],"format":{}}`); got["bitdepth"] != nil {
		t.Errorf("an MP3 has a bit depth of %v", got["bitdepth"])
	}
}
