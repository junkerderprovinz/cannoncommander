package shares_test

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/jobs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/shares"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/shares/targets"
)

// fakeTarget takes the files in memory and refuses the token "falsch".
type fakeTarget struct {
	account targets.Account

	mu      sync.Mutex
	name    string
	files   map[string]string
	opt     targets.Options
	revoked []targets.Link
	hold    chan struct{}
}

func (f *fakeTarget) Check(context.Context) error {
	if f.account.Token == "falsch" {
		return targets.ErrTokenRejected
	}
	return nil
}

func (f *fakeTarget) Share(ctx context.Context, name string, files []targets.File, opt targets.Options) (targets.Link, error) {
	if f.hold != nil {
		select {
		case <-f.hold:
		case <-ctx.Done():
			return targets.Link{}, ctx.Err()
		}
	}
	got := map[string]string{}
	for _, file := range files {
		r, err := file.Open()
		if err != nil {
			return targets.Link{}, err
		}
		b, err := io.ReadAll(r)
		r.Close()
		if err != nil {
			return targets.Link{}, err
		}
		got[file.Name] = string(b)
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.name, f.files, f.opt = name, got, opt
	return targets.Link{URL: "https://cloud.example.org/s/" + name, Ref: "ref-" + name}, nil
}

func (f *fakeTarget) Revoke(_ context.Context, link targets.Link) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.revoked = append(f.revoked, link)
	return nil
}

// withTargets makes every target a fakeTarget and returns the last one
// opened for each kind.
func withTargets(t *testing.T) map[string]*fakeTarget {
	opened := map[string]*fakeTarget{}
	var mu sync.Mutex
	connect := shares.Connect
	shares.Connect = func(_ v1.Deps, a targets.Account) (targets.Target, error) {
		mu.Lock()
		defer mu.Unlock()
		f := opened[a.Kind]
		if f == nil || f.account != a {
			f = &fakeTarget{account: a}
			opened[a.Kind] = f
		}
		return f, nil
	}
	t.Cleanup(func() { shares.Connect = connect })
	return opened
}

type targetList struct {
	Targets []shares.Target `json:"targets"`
}

func (e *env) targets(who string) []shares.Target {
	e.t.Helper()
	a := e.do("GET", "/share-targets", nil, "X-User", who)
	if a.code != http.StatusOK {
		e.t.Fatalf("list targets: %d %s", a.code, a.body)
	}
	var l targetList
	a.into(e.t, &l)
	return l.Targets
}

func (e *env) connect(body map[string]string) shares.Target {
	e.t.Helper()
	a := e.do("POST", "/share-targets", body, "X-User", "jdp")
	if a.code != http.StatusCreated {
		e.t.Fatalf("connect %v: %d %s", body, a.code, a.body)
	}
	var tg shares.Target
	a.into(e.t, &tg)
	return tg
}

func code(t *testing.T, a answer) string {
	t.Helper()
	var p v1.Problem
	a.into(t, &p)
	return p.Code
}

func TestOwnIsAlwaysTheFirstTargetAndTheDefault(t *testing.T) {
	e := newEnv(t)
	list := e.targets("anna")
	if len(list) != 1 || list[0].ID != "own" || list[0].Kind != targets.Own || !list[0].Default {
		t.Fatalf("targets %+v", list)
	}
	if c := list[0].Caps; !c.Expiry || !c.Limit || !c.Password {
		t.Errorf("own caps %+v", c)
	}
	if a := e.do("GET", "/share-targets", nil, "X-User", "gast"); a.code != http.StatusForbidden {
		t.Errorf("someone who may not share lists targets: %d", a.code)
	}
}

func TestConnectingATargetTestsItFirstAndKeepsTheTokenToItself(t *testing.T) {
	e := newEnv(t)
	withTargets(t)
	bad := map[string]string{"kind": "nextcloud", "address": "https://cloud.example.org", "user": "anna", "token": "falsch"}
	a := e.do("POST", "/share-targets", bad, "X-User", "jdp")
	if a.code != http.StatusBadRequest || code(t, a) != "tokenRejected" {
		t.Fatalf("a rejected token: %d %s", a.code, a.body)
	}
	if len(e.targets("jdp")) != 1 {
		t.Fatal("a failed test stored the target")
	}
	good := map[string]string{"kind": "nextcloud", "address": "https://cloud.example.org/", "user": "anna", "token": "app-passwort-123"}
	if a := e.do("POST", "/share-targets", good, "X-User", "anna"); a.code != http.StatusForbidden {
		t.Errorf("a user connects a target: %d", a.code)
	}
	tg := e.connect(good)
	if tg.Kind != targets.Nextcloud || tg.Name != "cloud.example.org" || tg.Address != "https://cloud.example.org" || tg.Account != "anna" || tg.Default {
		t.Errorf("target %+v", tg)
	}
	if c := tg.Caps; !c.Expiry || c.Limit || !c.Password {
		t.Errorf("caps %+v", c)
	}
	list := e.targets("anna")
	if len(list) != 2 || list[0].ID != "own" || list[1].ID != tg.ID {
		t.Fatalf("targets %+v", list)
	}
	for _, a := range []answer{e.do("GET", "/share-targets", nil, "X-User", "jdp"), e.do("POST", "/share-targets", good, "X-User", "jdp")} {
		if strings.Contains(string(a.body), "app-passwort-123") {
			t.Errorf("the token went out: %s", a.body)
		}
	}
}

func TestConnectingTheSameAccountTwiceIsRefused(t *testing.T) {
	e := newEnv(t)
	withTargets(t)
	e.connect(map[string]string{"kind": "rclone", "remote": "gdrive"})
	if a := e.do("POST", "/share-targets", map[string]string{"kind": "rclone", "remote": "gdrive"}, "X-User", "jdp"); a.code != http.StatusConflict {
		t.Errorf("the same remote again: %d %s", a.code, a.body)
	}
	if a := e.do("POST", "/share-targets", map[string]string{"kind": "own"}, "X-User", "jdp"); a.code != http.StatusConflict {
		t.Errorf("own once more: %d %s", a.code, a.body)
	}
}

func TestTheDefaultSwitchesAndFallsBackToOwn(t *testing.T) {
	e := newEnv(t)
	withTargets(t)
	tg := e.connect(map[string]string{"kind": "zipline", "address": "https://zip.example.org", "token": "tok"})
	if a := e.do("PUT", "/share-targets/default", map[string]string{"id": tg.ID}, "X-User", "anna"); a.code != http.StatusForbidden {
		t.Errorf("a user picks the default: %d", a.code)
	}
	if a := e.do("PUT", "/share-targets/default", map[string]string{"id": tg.ID}, "X-User", "jdp"); a.code != http.StatusOK {
		t.Fatalf("default: %d %s", a.code, a.body)
	}
	list := e.targets("anna")
	if list[0].Default || !list[1].Default {
		t.Fatalf("targets %+v", list)
	}
	if a := e.do("PUT", "/share-targets/default", map[string]string{"id": "weg"}, "X-User", "jdp"); a.code != http.StatusNotFound {
		t.Errorf("an unknown default: %d", a.code)
	}
	if a := e.do("DELETE", "/share-targets/"+tg.ID, nil, "X-User", "jdp"); a.code != http.StatusNoContent {
		t.Fatalf("delete: %d %s", a.code, a.body)
	}
	if list := e.targets("anna"); len(list) != 1 || !list[0].Default {
		t.Errorf("after the default went: %+v", list)
	}
}

func TestOwnCanBeRemovedAndConnectedAgain(t *testing.T) {
	e := newEnv(t)
	withTargets(t)
	tg := e.connect(map[string]string{"kind": "zipline", "address": "https://zip.example.org", "token": "tok"})
	if a := e.do("DELETE", "/share-targets/own", nil, "X-User", "anna"); a.code != http.StatusForbidden {
		t.Errorf("a user removes own: %d", a.code)
	}
	if a := e.do("DELETE", "/share-targets/own", nil, "X-User", "jdp"); a.code != http.StatusNoContent {
		t.Fatalf("delete own: %d %s", a.code, a.body)
	}
	if list := e.targets("anna"); len(list) != 1 || list[0].ID != tg.ID || !list[0].Default {
		t.Fatalf("without own: %+v", list)
	}
	a := e.do("POST", "/shares", map[string]any{"paths": []string{"/mnt/user/fotos/Urlaub"}, "target": "own"}, "X-User", "anna")
	if a.code != http.StatusBadRequest || code(t, a) != "noTarget" {
		t.Errorf("share through own while it is gone: %d %s", a.code, a.body)
	}
	if a := e.do("DELETE", "/share-targets/own", nil, "X-User", "jdp"); a.code != http.StatusNotFound {
		t.Errorf("delete own twice: %d", a.code)
	}
	back := e.connect(map[string]string{"kind": "own"})
	if back.ID != "own" {
		t.Errorf("own came back as %+v", back)
	}
	if list := e.targets("anna"); len(list) != 2 || list[0].ID != "own" || list[0].Default || !list[1].Default {
		t.Errorf("own back: %+v", list)
	}
	if a := e.do("POST", "/share-targets", map[string]string{"kind": "own"}, "X-User", "jdp"); a.code != http.StatusConflict {
		t.Errorf("connect own while it is there: %d %s", a.code, a.body)
	}
	if a := e.do("DELETE", "/share-targets/weg", nil, "X-User", "jdp"); a.code != http.StatusNotFound {
		t.Errorf("delete an unknown target: %d", a.code)
	}
}

// shareOut shares through a target and waits for the job.
func (e *env) shareOut(body map[string]any) (shares.Share, jobs.Job) {
	e.t.Helper()
	a := e.do("POST", "/shares", body, "X-User", "anna")
	if a.code != http.StatusAccepted {
		e.t.Fatalf("share: %d %s", a.code, a.body)
	}
	var sh shares.Share
	a.into(e.t, &sh)
	if sh.Job == "" {
		e.t.Fatalf("share %+v", sh)
	}
	return sh, e.waitJob(sh.Job)
}

func (e *env) waitJob(id string) jobs.Job {
	e.t.Helper()
	deadline := time.Now().Add(15 * time.Second)
	for {
		var j jobs.Job
		e.do("GET", "/jobs/"+id, nil, "X-User", "anna").into(e.t, &j)
		if !j.State.Open() {
			return j
		}
		if time.Now().After(deadline) {
			e.t.Fatalf("job %s still %s", id, j.State)
		}
		time.Sleep(20 * time.Millisecond)
	}
}

func TestAShareThroughATargetRunsAsAJobAndEndsWithTheLink(t *testing.T) {
	e := newEnv(t)
	opened := withTargets(t)
	tg := e.connect(map[string]string{"kind": "nextcloud", "address": "https://cloud.example.org", "user": "anna", "token": "app"})
	expires := time.Now().Add(72 * time.Hour).UTC().Truncate(time.Second)
	sh, j := e.shareOut(map[string]any{"paths": []string{"/mnt/user/fotos/Urlaub"}, "target": tg.ID, "password": "geheim", "expires": expires})
	if j.State != jobs.Done || j.Kind != shares.KindShareOut || j.Dest != "cloud.example.org" {
		t.Fatalf("job %+v", j)
	}
	raw, _ := json.Marshal(j.Result)
	var result shares.ShareOutResult
	if err := json.Unmarshal(raw, &result); err != nil || result != (shares.ShareOutResult{Share: sh.ID, Link: "https://cloud.example.org/s/Urlaub"}) {
		t.Errorf("result %s", raw)
	}
	f := opened[targets.Nextcloud]
	if f.name != "Urlaub" || len(f.files) != 2 || f.files["strand.jpg"] != "sonne" || f.files["2025/meer.jpg"] != "wellen" {
		t.Errorf("the target got %q: %v", f.name, f.files)
	}
	if f.opt.Password != "geheim" || (f.opt.Expiry-72*time.Hour).Abs() > time.Minute || f.opt.DownloadLimit != 0 {
		t.Errorf("options %+v", f.opt)
	}
	var got shares.Share
	e.do("GET", "/shares/"+sh.ID, nil, "X-User", "anna").into(t, &got)
	if got.State != shares.StateActive || got.Link != "https://cloud.example.org/s/Urlaub" || !got.Password ||
		got.Target == nil || got.Target.ID != tg.ID || got.Target.Kind != targets.Nextcloud || got.Target.Name != "cloud.example.org" {
		t.Errorf("share %+v", got)
	}
	var params string
	if err := e.deps.DB.QueryRow(`SELECT params FROM jobs WHERE id = ?`, j.ID).Scan(&params); err != nil || strings.Contains(params, "geheim") {
		t.Errorf("the job keeps %s, %v", params, err)
	}
	for _, path := range []string{"/shares", "/admin/shares", "/shares/" + sh.ID} {
		if a := e.do("GET", path, nil, "X-User", "jdp"); strings.Contains(string(a.body), "ref-Urlaub") {
			t.Errorf("%s shows the reference: %s", path, a.body)
		}
	}
}

func TestATargetRefusesOptionsItDoesNotKnow(t *testing.T) {
	e := newEnv(t)
	withTargets(t)
	tg := e.connect(map[string]string{"kind": "rclone", "remote": "gdrive"})
	for _, extra := range []map[string]any{{"password": "x"}, {"limit": 2}, {"expires": time.Now().Add(time.Hour)}, {"uploads": true}, {"slug": "mein-link"}} {
		body := map[string]any{"paths": []string{"/mnt/user/fotos/Urlaub"}, "target": tg.ID}
		for k, v := range extra {
			body[k] = v
		}
		a := e.do("POST", "/shares", body, "X-User", "anna")
		if a.code != http.StatusBadRequest || code(t, a) != "targetCannot" {
			t.Errorf("%v: %d %s", extra, a.code, a.body)
		}
	}
	if a := e.do("POST", "/shares", map[string]any{"paths": []string{"/mnt/user/fotos/Urlaub"}, "target": "weg"}, "X-User", "anna"); a.code != http.StatusBadRequest {
		t.Errorf("an unknown target: %d %s", a.code, a.body)
	}
}

func TestOwnAsTheTargetKeepsTheLinkHere(t *testing.T) {
	e := newEnv(t)
	a := e.do("POST", "/shares", map[string]any{"paths": []string{"/mnt/user/fotos/Urlaub"}, "target": "own"}, "X-User", "anna")
	if a.code != http.StatusCreated {
		t.Fatalf("share: %d %s", a.code, a.body)
	}
	var sh shares.Share
	a.into(t, &sh)
	if sh.Target != nil || sh.Job != "" || sh.State != shares.StateActive {
		t.Errorf("share %+v", sh)
	}
}

func TestAShareOnATargetIsNeitherServedHereNorChanged(t *testing.T) {
	e := newEnv(t)
	withTargets(t)
	tg := e.connect(map[string]string{"kind": "gokapi", "address": "https://gokapi.example.org", "token": "key"})
	sh, _ := e.shareOut(map[string]any{"paths": []string{"/mnt/user/dokumente/rechnung.pdf"}, "target": tg.ID})
	if a := e.do("GET", "/s/"+sh.Slug, nil); a.code != http.StatusNotFound {
		t.Errorf("the page here: %d %s", a.code, a.body)
	}
	a := e.do("PATCH", "/shares/"+sh.ID, map[string]any{"limit": 3}, "X-User", "anna")
	if a.code != http.StatusConflict || code(t, a) != "targetFixed" {
		t.Errorf("change: %d %s", a.code, a.body)
	}
	var addr shares.Address
	e.do("GET", "/shares/"+sh.ID+"/qr", nil, "X-User", "anna").into(t, &addr)
	if addr.URL != "https://cloud.example.org/s/rechnung.pdf" || !strings.HasPrefix(addr.QR, "<svg") {
		t.Errorf("address %q", addr.URL)
	}
}

func TestDeletingAShareOnATargetTakesTheLinkDown(t *testing.T) {
	e := newEnv(t)
	opened := withTargets(t)
	tg := e.connect(map[string]string{"kind": "zipline", "address": "https://zip.example.org", "token": "tok"})
	sh, _ := e.shareOut(map[string]any{"paths": []string{"/mnt/user/dokumente/rechnung.pdf"}, "target": tg.ID})
	if a := e.do("DELETE", "/shares/"+sh.ID, nil, "X-User", "anna"); a.code != http.StatusNoContent {
		t.Fatalf("delete: %d %s", a.code, a.body)
	}
	f := opened[targets.Zipline]
	if len(f.revoked) != 1 || f.revoked[0] != (targets.Link{URL: "https://cloud.example.org/s/rechnung.pdf", Ref: "ref-rechnung.pdf"}) {
		t.Errorf("revoked %v", f.revoked)
	}
}

func TestAShareOnATargetIsPendingWithoutALinkWhileItsJobCopies(t *testing.T) {
	e := newEnv(t)
	opened := withTargets(t)
	tg := e.connect(map[string]string{"kind": "zipline", "address": "https://zip.example.org", "token": "tok"})
	hold := make(chan struct{})
	opened[targets.Zipline].hold = hold
	a := e.do("POST", "/shares", map[string]any{"paths": []string{"/mnt/user/dokumente/rechnung.pdf"}, "target": tg.ID}, "X-User", "anna")
	if a.code != http.StatusAccepted {
		t.Fatalf("share: %d %s", a.code, a.body)
	}
	var sh shares.Share
	a.into(t, &sh)
	if sh.Job == "" || sh.State != shares.StatePending || sh.Link != "" {
		t.Errorf("share %+v", sh)
	}
	close(hold)
	if j := e.waitJob(sh.Job); j.State != jobs.Done {
		t.Errorf("job %s", j.State)
	}
}

func TestDeletingAShareWhileItsJobCopiesCancelsTheJob(t *testing.T) {
	e := newEnv(t)
	opened := withTargets(t)
	tg := e.connect(map[string]string{"kind": "zipline", "address": "https://zip.example.org", "token": "tok"})
	opened[targets.Zipline].hold = make(chan struct{})
	a := e.do("POST", "/shares", map[string]any{"paths": []string{"/mnt/user/dokumente/rechnung.pdf"}, "target": tg.ID}, "X-User", "anna")
	var sh shares.Share
	a.into(t, &sh)
	if a := e.do("DELETE", "/shares/"+sh.ID, nil, "X-User", "anna"); a.code != http.StatusNoContent {
		t.Fatalf("delete: %d %s", a.code, a.body)
	}
	if j := e.waitJob(sh.Job); j.State != jobs.Cancelled {
		t.Errorf("job %s", j.State)
	}
}
