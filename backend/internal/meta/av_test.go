package meta

import (
	"encoding/json"
	"testing"
	"time"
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

func TestFilmsTellWhatExplorerShowsOfThem(t *testing.T) {
	got := probed(t, `{"streams":[
		{"codec_type":"video","codec_name":"hevc","width":3840,"height":1920,"side_data_list":[{"side_data_type":"Spherical Mapping"},{"side_data_type":"Stereo 3D"}]},
		{"codec_type":"video","codec_name":"h264","width":1920,"height":1080},
		{"codec_type":"video","codec_name":"mjpeg","width":600,"height":900,"disposition":{"attached_pic":1}},
		{"codec_type":"audio","codec_name":"aac","sample_rate":"48000","channels":2}],
	 "chapters":[{"id":0,"start_time":"0.000000"},{"id":1,"start_time":"600.000000"}],
	 "format":{"duration":"5400","bit_rate":"18250000","tags":{"DIRECTOR":"Colin Levy","PRODUCER":"Ton Roosendaal","PRODUCTION_STUDIO":"Blender Studio","DATE_RELEASED":"2010-09-27"}}}`)
	expect(t, got, Values{
		"director": "Colin Levy", "producer": "Ton Roosendaal", "studio": "Blender Studio",
		"released": time.Date(2010, 9, 27, 0, 0, 0, 0, time.Local).UnixMilli(), "bitrate": int64(18250), "chapters": true,
		"videotracks": int64(2), "spherical": true, "stereo3d": true,
	})
}

func TestAPlainFilmSaysItHasNoChaptersAndIsFlat(t *testing.T) {
	got := probed(t, `{"streams":[{"codec_type":"video","codec_name":"h264","width":1280,"height":720,"tags":{"stereo_mode":"mono"}}],
	 "format":{"bit_rate":"4000000","tags":{"date":"2019"}}}`)
	expect(t, got, Values{"chapters": false, "videotracks": int64(1), "spherical": false, "stereo3d": false})
	if got["released"] != nil {
		t.Errorf("a year alone gave the release date %v", got["released"])
	}
	side := probed(t, `{"streams":[{"codec_type":"video","codec_name":"h264","width":1280,"height":720,"tags":{"stereo_mode":"left_right"}}],"format":{}}`)
	expect(t, side, Values{"stereo3d": true})
}

func TestSongsHaveNoFilmColumns(t *testing.T) {
	got := probed(t, `{"streams":[{"codec_type":"audio","codec_name":"mp3","sample_rate":"44100","channels":2}],"chapters":[{"id":0}],"format":{"bit_rate":"320000"}}`)
	for _, c := range []string{"chapters", "videotracks", "spherical", "stereo3d", "bitrate"} {
		if got[c] != nil {
			t.Errorf("%s = %#v", c, got[c])
		}
	}
}
