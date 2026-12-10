package tools

import (
	"context"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

func TestKnownVideoSitesPlayInTheirOwnPlayer(t *testing.T) {
	for in, want := range map[string]string{
		"https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=x":           "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
		"https://youtu.be/dQw4w9WgXcQ?t=42":                            "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=42",
		"https://m.youtube.com/shorts/dQw4w9WgXcQ":                     "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
		"https://vimeo.com/76979871":                                   "https://player.vimeo.com/video/76979871",
		"https://www.dailymotion.com/video/x8abc12":                    "https://www.dailymotion.com/embed/video/x8abc12",
		"https://dai.ly/x8abc12":                                       "https://www.dailymotion.com/embed/video/x8abc12",
		"https://www.pornhub.com/view_video.php?viewkey=6afbe4ec7b11a": "https://www.pornhub.com/embed/6afbe4ec7b11a",
		"https://de.pornhub.com/view_video.php?viewkey=6afbe4ec7b11a":  "https://www.pornhub.com/embed/6afbe4ec7b11a",
		"https://www.xvideos.com/video.ombiulf4516/60438997/0/a_title": "https://www.xvideos.com/embedframe/ombiulf4516",
		"https://www.xvideos.com/video60438997/a_title":                "https://www.xvideos.com/embedframe/60438997",
		"https://www.xnxx.com/video-175w908e/a_title":                  "https://www.xnxx.com/embedframe/175w908e",
		"https://xhamster.com/videos/a-title-xhtuh21":                  "https://xhamster.com/embed/xhtuh21",
		"https://spankbang.com/8abc1/video/a+title":                    "https://spankbang.com/8abc1/embed/",
		"https://xhamster.com/categories/amateur":                      "",
		"https://www.youtube.com/channel/UC38IQsAvIsxxjztdMZQtwHA":     "",
		"https://example.org/watch?v=dQw4w9WgXcQ":                      "",
	} {
		u, _ := url.Parse(in)
		if got := knownPlayer(u); got != want {
			t.Errorf("%s plays in %q, want %q", in, got, want)
		}
	}
}

func TestAPageTellsItsTitlePictureAndPlayer(t *testing.T) {
	base, _ := url.Parse("https://video.example/clips/42")
	p := readPage(strings.NewReader(`<!doctype html><html><head>
		<title>Fallback</title>
		<meta property="og:title" content="Sonnenaufgang &amp; Nebel">
		<meta property="og:site_name" content="Beispielvideo">
		<meta name="description" content="Zwei Minuten über dem Tal.">
		<meta property="og:image" content="/bilder/42.jpg">
		<meta property="og:video:type" content="text/html">
		<meta property="og:video:secure_url" content="https://video.example/embed/42">
		</head><body><title>not this</title></body></html>`), base)
	want := pageFacts{Title: "Sonnenaufgang & Nebel", Site: "Beispielvideo", Description: "Zwei Minuten über dem Tal.",
		Image: "https://video.example/bilder/42.jpg", Player: "https://video.example/embed/42"}
	if p != want {
		t.Errorf("read %+v, want %+v", p, want)
	}
}

func TestAPagePrefersItsEmbeddedPlayerToTheBareVideoFile(t *testing.T) {
	base, _ := url.Parse("https://video.example/view?id=7")
	p := readPage(strings.NewReader(`<html><head>
		<meta property="og:video" content="https://cdn.video.example/7.mp4?validto=1">
		<meta property="og:video:type" content="video/mp4">
		<meta name="twitter:player" content="https://video.example/embed/7">
		</head></html>`), base)
	if p.Player != "https://video.example/embed/7" {
		t.Errorf("plays in %q, want the embedded player", p.Player)
	}
}

func TestAPageNamesItsPlayerInStructuredData(t *testing.T) {
	base, _ := url.Parse("https://video.example/video-7/")
	p := readPage(strings.NewReader(`<html><head><title>Clip</title></head><body><p>text</p>
		<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"x"}</script>
		<script type="application/ld+json">[{"@type":"VideoObject","name":"Clip","embedUrl":"https:\/\/video.example\/embed\/7\/"}]</script>
		</body></html>`), base)
	if p.Player != "https://video.example/embed/7/" {
		t.Errorf("plays in %q, want the embedUrl", p.Player)
	}
}

func TestStructuredDataInTheHeadNamesThePlayerToo(t *testing.T) {
	base, _ := url.Parse("https://video.example/watch/7")
	p := readPage(strings.NewReader(`<html><head><title>Clip</title>
		<script type="application/ld+json">{"@type":"WebPage","video":{"@type":"VideoObject","embedUrl":"https://video.example/embed/7"}}</script>
		</head><body></body></html>`), base)
	if p.Player != "https://video.example/embed/7" {
		t.Errorf("plays in %q, want the embedUrl", p.Player)
	}
}

func TestAPageWithoutOpenGraphKeepsItsTitleAndNoPlayer(t *testing.T) {
	base, _ := url.Parse("https://example.org/")
	p := readPage(strings.NewReader(`<html><head><title> Nur ein Titel </title>
		<meta name="twitter:player" content="http://unsicher.example/player"></head></html>`), base)
	if p.Title != "Nur ein Titel" || p.Player != "" {
		t.Errorf("read %+v, a page without a player over https should have none", p)
	}
}

func TestTheWebPageComesWithItsPictureInline(t *testing.T) {
	e := newEnv(t)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/bild.png":
			w.Header().Set("Content-Type", "image/png")
			io.WriteString(w, "\x89PNG")
		default:
			io.WriteString(w, `<html><head><title>Clip</title><meta property="og:image" content="/bild.png">
				<meta property="og:video" content="https://example.org/clip.mp4"><meta property="og:video:type" content="video/mp4"></head></html>`)
		}
	}))
	defer srv.Close()
	saved := fetchClient.Transport
	fetchClient.Transport = &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "tcp", srv.Listener.Addr().String())
	}}
	defer func() { fetchClient.Transport = saved }()

	var got WebPage
	if code := e.call("anna", "GET", "/tools/webpage?url="+url.QueryEscape("http://example.org/clip"), nil, &got); code != http.StatusOK {
		t.Fatalf("answered %d", code)
	}
	if got.Title != "Clip" || got.Image != "data:image/png;base64,iVBORw==" || got.Player != "https://example.org/clip.mp4" {
		t.Errorf("got %+v", got)
	}
}

func TestAKnownPlayerStaysWhenThePageTurnsTheServerAway(t *testing.T) {
	e := newEnv(t)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "Just a moment...", http.StatusForbidden)
	}))
	defer srv.Close()
	saved := fetchClient.Transport
	fetchClient.Transport = &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "tcp", srv.Listener.Addr().String())
	}}
	defer func() { fetchClient.Transport = saved }()

	var got WebPage
	if code := e.call("anna", "GET", "/tools/webpage?url="+url.QueryEscape("http://spankbang.com/8abc1/video/a+title"), nil, &got); code != http.StatusOK {
		t.Fatalf("answered %d", code)
	}
	if got.Player != "https://spankbang.com/8abc1/embed/" {
		t.Errorf("got %+v", got)
	}
}

func TestTheWebPageStaysOutOfTheLocalNetwork(t *testing.T) {
	e := newEnv(t)
	if code := e.call("anna", "GET", "/tools/webpage?url="+url.QueryEscape("http://192.168.1.1/"), nil, nil); code != http.StatusBadRequest {
		t.Errorf("a router's page answered %d", code)
	}
}
