package tools

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/version"
)

// WebPage is what the preview shows for a web address: the page's title and
// picture, and the player its video plays in, if it has one.
type WebPage struct {
	URL         string `json:"url"`
	Title       string `json:"title,omitempty"`
	Site        string `json:"site,omitempty"`
	Description string `json:"description,omitempty"`
	Image       string `json:"image,omitempty"`
	Player      string `json:"player,omitempty"`
}

type pageFacts struct {
	Title, Site, Description, Image, Player string
}

const (
	pageLimit  = 1 << 20
	imageLimit = 3 << 20
)

var (
	youTubeID = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)
	vimeoID   = regexp.MustCompile(`^\d+$`)
	tubeID    = regexp.MustCompile(`^[A-Za-z0-9]+$`)
	startTime = regexp.MustCompile(`^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$`)
)

// knownPlayer is the embedded player of a video on a site whose pages load
// their video by script, name no player for a reader without one, or turn a
// server away. YouTube plays without cookies until someone presses play.
func knownPlayer(u *url.URL) string {
	host := strings.TrimPrefix(strings.ToLower(u.Hostname()), "www.")
	parts := strings.Split(strings.Trim(u.Path, "/"), "/")
	switch host {
	case "youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "youtu.be":
		id := ""
		switch {
		case host == "youtu.be":
			id = parts[0]
		case parts[0] == "watch":
			id = u.Query().Get("v")
		case len(parts) == 2 && (parts[0] == "shorts" || parts[0] == "live" || parts[0] == "embed"):
			id = parts[1]
		}
		if !youTubeID.MatchString(id) {
			return ""
		}
		out := "https://www.youtube-nocookie.com/embed/" + id
		if s := startAt(u.Query().Get("t") + u.Query().Get("start")); s > 0 {
			out += "?start=" + strconv.Itoa(s)
		}
		return out
	case "vimeo.com", "player.vimeo.com":
		if id := parts[len(parts)-1]; vimeoID.MatchString(id) {
			return "https://player.vimeo.com/video/" + id
		}
	case "dailymotion.com", "dai.ly":
		id := ""
		if host == "dai.ly" {
			id = parts[0]
		} else if len(parts) == 2 && parts[0] == "video" {
			id, _, _ = strings.Cut(parts[1], "_")
		}
		if id != "" {
			return "https://www.dailymotion.com/embed/video/" + url.PathEscape(id)
		}
	}
	site := host
	if i := strings.LastIndex(host, "."); i > 0 {
		site = host[strings.LastIndex(host[:i], ".")+1:]
	}
	switch site {
	case "pornhub.com":
		if k := u.Query().Get("viewkey"); parts[0] == "view_video.php" && tubeID.MatchString(k) {
			return "https://www.pornhub.com/embed/" + k
		}
	case "xvideos.com", "xnxx.com":
		if id := strings.TrimLeft(strings.TrimPrefix(parts[0], "video"), ".-"); len(parts) > 1 && id != parts[0] && tubeID.MatchString(id) {
			return "https://www." + site + "/embedframe/" + id
		}
	case "xhamster.com":
		if len(parts) == 2 && parts[0] == "videos" {
			if id := parts[1][strings.LastIndex(parts[1], "-")+1:]; tubeID.MatchString(id) {
				return "https://xhamster.com/embed/" + id
			}
		}
	case "spankbang.com":
		if len(parts) > 1 && parts[1] == "video" && tubeID.MatchString(parts[0]) {
			return "https://spankbang.com/" + parts[0] + "/embed/"
		}
	}
	return ""
}

// startAt reads a start time such as 42, 42s or 1m30s into seconds.
func startAt(t string) int {
	m := startTime.FindStringSubmatch(t)
	if m == nil {
		return 0
	}
	h, _ := strconv.Atoi(m[1])
	mins, _ := strconv.Atoi(m[2])
	s, _ := strconv.Atoi(m[3])
	return h*3600 + mins*60 + s
}

// oEmbedOf is where a known video site answers for one of its videos, which
// spares the consent page a fetch of the video page itself may land on.
func oEmbedOf(u *url.URL) string {
	q := url.QueryEscape(u.String())
	switch strings.TrimPrefix(strings.ToLower(u.Hostname()), "www.") {
	case "youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be":
		return "https://www.youtube.com/oembed?format=json&url=" + q
	case "vimeo.com":
		return "https://vimeo.com/api/oembed.json?url=" + q
	case "dailymotion.com", "dai.ly":
		return "https://www.dailymotion.com/services/oembed?format=json&url=" + q
	}
	return ""
}

// readPage reads a page's Open Graph and Twitter card values, and failing a
// player there, the one its schema.org data names. A player has to be on
// https, which a page served over https may frame.
func readPage(r io.Reader, base *url.URL) pageFacts {
	z := html.NewTokenizer(io.LimitReader(r, pageLimit))
	title, meta, embed := readHead(z)
	p := finish(title, meta, base)
	if p.Player == "" && embed == "" {
		embed = embedURL(z)
	}
	if p.Player == "" {
		p.Player = resolve(base, embed, true)
	}
	return p
}

func readHead(z *html.Tokenizer) (title string, meta map[string]string, embed string) {
	meta = map[string]string{}
	inTitle := false
	for {
		switch z.Next() {
		case html.ErrorToken:
			return
		case html.TextToken:
			if inTitle && title == "" {
				title = strings.TrimSpace(string(z.Text()))
			}
		case html.EndTagToken:
			name, _ := z.TagName()
			switch atom.Lookup(name) {
			case atom.Title:
				inTitle = false
			case atom.Head:
				return
			}
		case html.StartTagToken, html.SelfClosingTagToken:
			name, more := z.TagName()
			switch atom.Lookup(name) {
			case atom.Body:
				return
			case atom.Title:
				inTitle = true
			case atom.Script:
				if s := ldEmbed(z, more); embed == "" {
					embed = s
				}
			case atom.Meta:
				var key, val string
				for more {
					var k, v []byte
					k, v, more = z.TagAttr()
					switch string(k) {
					case "property", "name":
						key = strings.ToLower(string(v))
					case "content":
						val = strings.TrimSpace(string(v))
					}
				}
				if _, seen := meta[key]; key != "" && !seen {
					meta[key] = val
				}
			}
		}
	}
}

// finish prefers a site's embedded player to its bare video file, which tube
// sites hand out with a token that only the server's own fetch may use.
func finish(title string, m map[string]string, base *url.URL) pageFacts {
	first := func(keys ...string) string {
		for _, k := range keys {
			if m[k] != "" {
				return m[k]
			}
		}
		return ""
	}
	p := pageFacts{Title: title}
	if t := first("og:title", "twitter:title"); t != "" {
		p.Title = t
	}
	p.Site = first("og:site_name")
	p.Description = first("og:description", "twitter:description", "description")
	p.Image = resolve(base, first("og:image:secure_url", "og:image", "og:image:url", "twitter:image"), false)
	p.Player = resolve(base, first("twitter:player"), true)
	if t := m["og:video:type"]; p.Player == "" && (t == "" || t == "text/html" || strings.HasPrefix(t, "video/")) {
		p.Player = resolve(base, first("og:video:secure_url", "og:video:url", "og:video"), true)
	}
	return p
}

// embedURL reads the rest of the page for the player a schema.org VideoObject
// names, which some sites give in place of a card.
func embedURL(z *html.Tokenizer) string {
	for {
		switch z.Next() {
		case html.ErrorToken:
			return ""
		case html.StartTagToken:
			if name, more := z.TagName(); atom.Lookup(name) == atom.Script {
				if s := ldEmbed(z, more); s != "" {
					return s
				}
			}
		}
	}
}

// ldEmbed is the embedUrl of the script element the tokenizer stands on, when
// that script holds JSON-LD.
func ldEmbed(z *html.Tokenizer, more bool) string {
	ld := false
	for more {
		var k, v []byte
		k, v, more = z.TagAttr()
		ld = ld || string(k) == "type" && strings.EqualFold(strings.TrimSpace(string(v)), "application/ld+json")
	}
	var data any
	if !ld || z.Next() != html.TextToken || json.Unmarshal(z.Text(), &data) != nil {
		return ""
	}
	return embedIn(data)
}

func embedIn(v any) string {
	switch v := v.(type) {
	case []any:
		for _, w := range v {
			if s := embedIn(w); s != "" {
				return s
			}
		}
	case map[string]any:
		if s, ok := v["embedUrl"].(string); ok && s != "" {
			return s
		}
		if s := embedIn(v["@graph"]); s != "" {
			return s
		}
		return embedIn(v["video"])
	}
	return ""
}

func resolve(base *url.URL, ref string, httpsOnly bool) string {
	if ref == "" {
		return ""
	}
	u, err := base.Parse(ref)
	if err != nil || (u.Scheme != "https" && (httpsOnly || u.Scheme != "http")) {
		return ""
	}
	return u.String()
}

func (h handlers) webPage(w http.ResponseWriter, r *http.Request) error {
	addr, err := parseFetchURL(r.URL.Query().Get("url"))
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	out := WebPage{URL: addr.String(), Player: knownPlayer(addr)}
	var facts pageFacts
	if oe := oEmbedOf(addr); oe != "" && out.Player != "" {
		facts, err = readOEmbed(ctx, oe)
	} else {
		facts, err = readURL(ctx, addr)
	}
	if err != nil && out.Player == "" {
		if errors.Is(err, errPrivate) {
			return v1.Errorf(http.StatusBadRequest, errPrivate.Error())
		}
		return v1.Errorf(http.StatusBadGateway, "the page could not be loaded")
	}
	out.Title, out.Site, out.Description = facts.Title, facts.Site, facts.Description
	if out.Player == "" {
		out.Player = facts.Player
	}
	if facts.Image != "" {
		out.Image = inlineImage(ctx, facts.Image)
	}
	return v1.WriteJSON(w, r, http.StatusOK, out)
}

func get(ctx context.Context, addr string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, addr, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "CannonCommander/"+version.Version)
	resp, err := fetchClient.Do(req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		resp.Body.Close()
		return nil, errors.New(resp.Status)
	}
	return resp, nil
}

// readURL reads a page, or takes the address itself as the picture or the
// video when it leads straight to one.
func readURL(ctx context.Context, addr *url.URL) (pageFacts, error) {
	resp, err := get(ctx, addr.String())
	if err != nil {
		return pageFacts{}, err
	}
	defer resp.Body.Close()
	ctype, _, _ := mime.ParseMediaType(resp.Header.Get("Content-Type"))
	final := resp.Request.URL
	switch {
	case strings.HasPrefix(ctype, "video/"):
		return pageFacts{Title: NameFromURL(final), Player: resolve(final, final.String(), true)}, nil
	case strings.HasPrefix(ctype, "image/"):
		return pageFacts{Title: NameFromURL(final), Image: final.String()}, nil
	}
	return readPage(resp.Body, final), nil
}

func readOEmbed(ctx context.Context, addr string) (pageFacts, error) {
	resp, err := get(ctx, addr)
	if err != nil {
		return pageFacts{}, err
	}
	defer resp.Body.Close()
	var o struct {
		Title     string `json:"title"`
		Author    string `json:"author_name"`
		Provider  string `json:"provider_name"`
		Thumbnail string `json:"thumbnail_url"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, pageLimit)).Decode(&o); err != nil {
		return pageFacts{}, err
	}
	return pageFacts{Title: o.Title, Site: o.Provider, Description: o.Author, Image: o.Thumbnail}, nil
}

// inlineImage hands the picture over as a data URL, as the app's page loads
// no pictures from elsewhere. One that fails to load is left out.
func inlineImage(ctx context.Context, addr string) string {
	if _, err := parseFetchURL(addr); err != nil {
		return ""
	}
	resp, err := get(ctx, addr)
	if err != nil {
		return ""
	}
	defer resp.Body.Close()
	ctype, _, _ := mime.ParseMediaType(resp.Header.Get("Content-Type"))
	if !strings.HasPrefix(ctype, "image/") || ctype == "image/svg+xml" {
		return ""
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, imageLimit+1))
	if err != nil || len(data) > imageLimit {
		return ""
	}
	return "data:" + ctype + ";base64," + base64.StdEncoding.EncodeToString(data)
}
