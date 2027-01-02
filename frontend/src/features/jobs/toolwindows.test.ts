import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type App, type Component, createApp, h, nextTick } from 'vue';
import type { Item } from '@/api/client';
import { tools } from '@/api/tools';
import { type GatherPlan, type Job, ops } from '@/api/ops';
import { type PermsScan, unraid } from '@/api/unraid';
import { run } from '@/core/actions';
import { host } from '@/core/host';
import { prefs } from '@/core/prefs';
import { toasts } from '@/core/toast';
import { win, winStack } from '@/core/windows';
import { loadFeatures } from '@/features';
import { compareDirs, startSync } from '@/features/compare/sync';
import { useUnraid } from '@/features/unraid/state';
import { Up } from '@/features/upload/queue';
import { registerFileActions } from '@/files/actions';
import { setLanguage } from '@/i18n';
import { useJobs } from '@/stores/jobs';
import { useListing } from '@/stores/listing';
import { usePanels } from '@/stores/panels';
import { useUser } from '@/stores/user';

const HERE = '/mnt/user/Fotos';
const item = (name: string, size = 1): Item => ({ name, dir: false, size, time: 0, mode: '0664', owner: 'jdp', group: 'jdp' });
// The store outlives each test here, so every test gets a job of its own.
let id = '', made = 0;
const job = (kind: string, over: Partial<Job> = {}): Job => ({
  id, kind, owner: 'jdp', state: 'running', position: 0, name: 'Urlaub', count: 1, dest: HERE, totalBytes: 10, doneBytes: 0,
  totalFiles: 1, doneFiles: 0, rate: 0, left: null, cap: 0, waitForParity: false, failedItems: 0, createdAt: '2026-11-20T09:30:00Z', ...over,
});
const top = () => winStack.at(-1)!;
const st = <T>() => top().props!.st as T;
const settle = () => new Promise((r) => setTimeout(r, 0));
function press(label: string) {
  const w = top(), f = w.foot.find((b) => b.label === label)!;
  if (!f.run || f.run(w.el!) !== false) w.close();
}
async function startsIn(label: string, kind: string) {
  const w = top(), started = vi.spyOn(ops, 'startJob').mockResolvedValue(job(kind));
  press(label);
  await vi.waitFor(() => expect(started).toHaveBeenCalled());
  await settle();
  expect(winStack).toEqual([w]);
  expect(w.props).toMatchObject({ id });
  return w;
}

beforeAll(() => {
  setLanguage('de');
  setActivePinia(createPinia());
  Object.assign(host, { desktop: false, os: 'linux' });
  usePanels();
  registerFileActions();
  loadFeatures();
});

beforeEach(() => {
  const F = usePanels(), listing = useListing();
  id = `k${++made}`;
  winStack.splice(0);
  toasts.splice(0);
  vi.restoreAllMocks();
  Object.assign(prefs, { keepJobWindow: false, quietToasts: false, dual: false });
  F.T().path = HERE;
  listing.lists.set(HERE, { path: HERE, items: [item('Urlaub.jpg', 5 * 2 ** 20), item('Urlaub.zip'), item('Film.mkv.001')] });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const path = new URL(url, 'http://cc.test').searchParams.get('path');
    return new Response(null, { status: path && useListing().lists.has(path) ? 304 : 404 });
  }));
});
const pick = (name: string) => { usePanels().T().marked = new Set([name]); };

describe('a tool window that starts a job', () => {
  it('Verpacken turns into the window that shows the packing on the way into the archive', async () => {
    pick('Urlaub.jpg');
    run('pack');
    st<{ file: string }>().file = 'Urlaub.zip';
    const w = await startsIn('Verpacken', 'pack');
    expect(w.props!.route).toMatchObject({ fromLabel: 'Fotos', toLabel: 'Urlaub.zip' });
  });

  it('Entpacken turns into the window that shows the unpacking on the way out of the archive', async () => {
    pick('Urlaub.zip');
    run('unpack');
    st<{ ok: boolean }>().ok = true;
    const w = await startsIn('Entpacken', 'unpack');
    expect(w.props!.route).toMatchObject({ fromLabel: 'Urlaub.zip', toLabel: 'Urlaub' });
  });

  it('Datei aufteilen turns into the window that shows the split on the way from the file to its parts', async () => {
    pick('Urlaub.jpg');
    run('split');
    Object.assign(st<object>(), { count: 3, ok: true });
    const w = await startsIn('Datei aufteilen', 'split');
    expect(w.props!.route).toMatchObject({ fromLabel: 'Urlaub.jpg', toLabel: 'Fotos' });
  });

  it('Zusammenfügen turns into the window that shows the combining on the way from the parts to the file', async () => {
    pick('Film.mkv.001');
    run('combine');
    Object.assign(st<object>(), { file: 'Film.mkv', ok: true });
    const w = await startsIn('Zusammenfügen', 'combine');
    expect(w.props!.route).toMatchObject({ toLabel: 'Film.mkv' });
  });

  it('Von Adresse laden turns into the window that shows the download', async () => {
    run('fetchUrl');
    Object.assign(st<object>(), { url: 'https://example.org/Urlaub.jpg', name: 'Urlaub.jpg' });
    const w = await startsIn('Laden', 'fetchUrl');
    expect(w.props!.route).toMatchObject({ fromLabel: 'example.org', toLabel: 'Fotos' });
  });

  it('Synchronisieren shows the sync in its own window', async () => {
    vi.spyOn(ops, 'startJob').mockResolvedValue(job('sync'));
    const w = win({ title: 'Synchronisieren', body: 'plan', wide: true, foot: [] });
    await startSync(HERE, '/mnt/user/Backup', [{ rel: 'a.jpg', act: 'copy', to: 'R' } as never], w);
    expect(winStack).toEqual([w]);
    expect(w.props).toMatchObject({ id });
  });

  it('says how the job went in the corner only once its window has closed by itself', async () => {
    pick('Urlaub.jpg');
    run('pack');
    st<{ file: string }>().file = 'Urlaub.zip';
    await startsIn('Verpacken', 'pack');
    useJobs().upsert(job('pack', { state: 'done', result: { path: HERE + '/Urlaub.zip' } }));
    expect(winStack).toHaveLength(0);
    expect(toasts.filter((t) => t.kind === 'ok').map((t) => t.act?.label)).toEqual(['Pfad kopieren']);
  });
});

// The body as the window draws it, with the start of its foot.
const drawn: App[] = [];
afterEach(() => { for (const app of drawn.splice(0)) app.unmount(); document.body.replaceChildren(); });

async function body() {
  const w = top(), host = document.body.appendChild(document.createElement('div'));
  const app = createApp({ render: () => h('div', [h(w.body as Component, w.props), w.startBody ? h(w.startBody, w.props) : null]) });
  app.mount(host);
  drawn.push(app);
  for (let i = 0; i < 3; i++) await nextTick();
  return host;
}

describe('the pack and unpack windows', () => {
  it('Entpacken shows the way out of the archive, with its own folder at the start of the foot', async () => {
    pick('Urlaub.zip');
    run('unpack');
    expect(top().house).toBe('route');
    const el = await body();
    expect(el.querySelector('.house-head')!.textContent).toBe('Urlaub.zip entpacken?');
    expect(el.querySelector('#x-own')).not.toBeNull();
    expect(el.querySelector('#x-clash')).not.toBeNull();
  });

  it('Verpacken shows the way into the archive, and its format, compression and password behind Erweitert', async () => {
    pick('Urlaub.jpg');
    run('pack');
    expect(top().house).toBe('route');
    const el = await body();
    expect(el.querySelector('.house-head')!.textContent).toBe('Urlaub.jpg verpacken?');
    expect(el.querySelector('#k-name')).not.toBeNull();
    expect(el.querySelector('#k-fmt')).toBeNull();
    st<{ more: boolean }>().more = true;
    await nextTick();
    expect(el.querySelector('#k-fmt')).not.toBeNull();
    expect(el.querySelector('#k-pw')).not.toBeNull();
  });

  it('Verpacken waits until the password is typed twice, and packs without one', async () => {
    pick('Urlaub.jpg');
    run('pack');
    const el = await body();
    st<{ more: boolean; file: string }>().more = true;
    st<{ file: string }>().file = 'Urlaub.zip';
    await nextTick();
    const primary = () => top().foot!.find((b) => b.primary)!;
    const type = async (sel: string, value: string) => {
      const input = el.querySelector<HTMLInputElement>(sel)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await nextTick();
      await nextTick();
    };
    expect(primary().disabled).toBe(false);
    await type('#k-pw', 'geheim');
    expect(primary().disabled).toBe(true);
    await type('#k-pw-confirm', 'geheim');
    expect(primary().disabled).toBe(false);
  });
});

describe('the split and combine windows', () => {
  it('Datei aufteilen shows the way from the file to its parts, with the sum file at the start of the foot', async () => {
    pick('Urlaub.jpg');
    run('split');
    expect(top().house).toBe('route');
    const el = await body();
    expect(el.querySelector('.house-head')!.textContent).toBe('Urlaub.jpg aufteilen?');
    expect(el.querySelector('#t-size')).not.toBeNull();
    expect(el.querySelector('#t-custom')).toBeNull();
    expect(el.querySelector('#t-sum')).not.toBeNull();
    st<{ size: string }>().size = 'custom';
    await nextTick();
    expect(el.querySelector('#t-custom')).not.toBeNull();
  });

  it('Datei aufteilen says when the file is smaller than one part', async () => {
    pick('Urlaub.jpg');
    run('split');
    const el = await body();
    expect(el.querySelector('.house-hint')!.textContent).toBe('Die Datei ist kleiner als ein Teil');
  });

  it('Zusammenfügen shows the way from the parts to the whole file and names the parts that are missing', async () => {
    useListing().lists.set(HERE, { path: HERE, items: [item('Film.mkv.001', 3), item('Film.mkv.003', 2)] });
    pick('Film.mkv.001');
    run('combine');
    expect(top().house).toBe('route');
    const el = await body();
    expect(el.querySelector('.house-head')!.textContent).toBe('Film.mkv zusammenfügen?');
    expect(el.querySelector('.house-err')!.textContent).toBe('Es fehlt .002');
    expect(el.querySelector('#j-name')).not.toBeNull();
    expect(el.querySelector('#j-drop')).not.toBeNull();
    expect(el.querySelector('#j-check')).toBeNull();
  });

  it('Zusammenfügen offers the check at the start of the foot only beside a sum of the whole file', async () => {
    useListing().lists.set(HERE, { path: HERE, items: [item('Film.mkv.001'), item('Film.mkv.002'), item('Film.mkv.sha256')] });
    pick('Film.mkv.001');
    run('combine');
    const el = await body();
    expect(el.querySelector('#j-check')).not.toBeNull();
    expect(st<{ check: boolean }>().check).toBe(true);
  });
});

describe('the download window', () => {
  it('shows the way from the folder to this device, with the format and the name of the archive', async () => {
    usePanels().T().marked = new Set(['Urlaub.jpg', 'Urlaub.zip']);
    run('download');
    expect(top().house).toBe('route');
    const el = await body();
    expect(el.querySelector('.house-head')!.textContent).toBe('2 Objekte herunterladen?');
    expect([...el.querySelectorAll('figcaption')].map((f) => f.textContent)).toEqual(['Fotos', 'Fotos.zip']);
    st<{ format: string }>().format = 'tgz';
    await nextTick();
    expect(el.querySelectorAll('figcaption')[1]!.textContent).toBe('Fotos.tar.gz');
  });
});

describe('the fetch window', () => {
  it('shows the way from the web to the folder and asks about the file the address names', async () => {
    run('fetchUrl');
    expect(top().house).toBe('route');
    const el = await body();
    expect(el.querySelector('.house-head')!.textContent).toBe('Eine Datei aus dem Netz laden');
    Object.assign(st<object>(), { url: 'https://example.org/Urlaub.jpg', name: 'Urlaub.jpg' });
    await nextTick();
    expect(el.querySelector('.house-head')!.textContent).toBe('Urlaub.jpg laden?');
    expect(el.querySelector('figcaption')!.textContent).toBe('example.org');
  });
});

const labels = () => top().foot.filter((f) => f.label).map((f) => f.label);

describe('the archive test', () => {
  async function testing() {
    const started = vi.spyOn(ops, 'startJob').mockResolvedValue(job('testArchive', { name: 'Urlaub.zip' }));
    pick('Urlaub.zip');
    run('testArchive');
    const w = top();
    await vi.waitFor(() => expect(started).toHaveBeenCalled());
    await settle();
    return w;
  }
  const tested = (a: object) => useJobs().upsert(job('testArchive', { state: 'done', result: { archives: [{ path: HERE + '/Urlaub.zip', members: 3, ...a }] } }));

  it('keeps its own window with its rows and opens no other', async () => {
    const w = await testing();
    expect(winStack).toEqual([w]);
    expect(w.props).toHaveProperty('st');
    expect(toasts.filter((t) => t.kind === 'ok')).toHaveLength(0);
  });

  it('shows the archive on its way to the check, with the background, a cancel and the pause in its foot', async () => {
    const w = await testing();
    expect(w.house).toBe('route');
    const el = await body();
    expect(el.querySelector('.house-head')!.textContent).toBe('Wird getestet');
    expect(el.querySelectorAll('#at-list .at-row')).toHaveLength(1);
    expect(labels()).toEqual(['Im Hintergrund', 'Abbrechen', 'Anhalten']);
  });

  it('says the archive is fine once the test is through', async () => {
    await testing();
    const el = await body();
    tested({ ok: true });
    await nextTick();
    expect(el.querySelector('.house-head')!.textContent).toBe('Das Archiv ist in Ordnung');
    expect(el.querySelector('.house-end:last-child [data-part="seal"]')).not.toBeNull();
    expect(labels()).toEqual(['Schließen']);
  });

  it('marks where a damaged archive broke and that it stays red in the list', async () => {
    await testing();
    const el = await body();
    tested({ ok: false, damage: { reason: 'CRC falsch', entry: 'a.jpg' } });
    await nextTick();
    expect(el.querySelector('.house-head')!.textContent).toBe('1 Archiv ist defekt');
    expect(el.querySelector('.house-sub')!.textContent).toBe('Defekte Archive bleiben in der Liste rot markiert');
    expect(el.querySelector('.house-break')).not.toBeNull();
  });

  it('tests again from its foot after the job failed', async () => {
    await testing();
    const again = vi.spyOn(ops, 'startJob').mockResolvedValue(job('testArchive'));
    useJobs().upsert(job('testArchive', { state: 'failed', error: 'weg' }));
    expect(labels()).toEqual(['Schließen', 'Wiederholen']);
    press('Wiederholen');
    await vi.waitFor(() => expect(again).toHaveBeenCalled());
  });
});

describe('the checksum windows', () => {
  async function making() {
    const started = vi.spyOn(ops, 'startJob').mockResolvedValue(job('checksum'));
    pick('Urlaub.jpg');
    run('checksum');
    await vi.waitFor(() => expect(started).toHaveBeenCalled());
    await settle();
    return body();
  }

  it('Prüfsummen erstellen shows the files on their way to the list and follows its job in the foot', async () => {
    const el = await making();
    expect(top().house).toBe('route');
    expect(el.querySelector('.house-head')!.textContent).toBe('Prüfsummen werden berechnet');
    expect(el.querySelector('#c-algo')).not.toBeNull();
    expect(el.querySelector('#c-name')).toBeNull();
    expect(labels()).toEqual(['Abbrechen', 'Anhalten']);
  });

  it('Prüfsummen erstellen offers to save the list once every sum is in', async () => {
    const el = await making();
    useJobs().upsert(job('checksum', { state: 'done', result: { algo: 'sha256', files: [{ path: HERE + '/Urlaub.jpg', name: 'Urlaub.jpg', hash: 'ab12' }] } }));
    await nextTick();
    expect(el.querySelector('.house-head')!.textContent).toBe('Prüfsummen für 1 Datei');
    expect(el.querySelector('#c-name')).not.toBeNull();
    expect(el.querySelector('#c-list .bk-hash')!.textContent).toBe('ab12');
    expect(labels()).toEqual(['Schließen', 'Als .sha256 speichern']);
  });

  async function checked(state: string) {
    run('checksumVerify');
    const el = await body();
    vi.spyOn(tools, 'parseSums').mockResolvedValue([{ name: 'Urlaub.jpg', hash: 'ab12' }]);
    const started = vi.spyOn(ops, 'startJob').mockResolvedValue(job('verify'));
    Object.assign(st<object>(), { mode: 'paste', text: 'ab12  Urlaub.jpg' });
    press('Prüfen');
    await vi.waitFor(() => expect(started).toHaveBeenCalled());
    await settle();
    useJobs().upsert(job('verify', { state: 'done', result: { lines: [{ name: 'Urlaub.jpg', algo: 'sha256', state }] } }));
    await nextTick();
    return el;
  }

  it('Prüfsummen prüfen asks for a list before it checks anything', async () => {
    run('checksumVerify');
    expect(top().house).toBe('route');
    const el = await body();
    expect(el.querySelector('.house-head')!.textContent).toBe('Prüfsummen prüfen');
    expect(labels()).toEqual(['Schließen', 'Prüfen']);
  });

  it('Prüfsummen prüfen lands a seal once every file matches', async () => {
    const el = await checked('ok');
    expect(el.querySelector('.house-head')!.textContent).toBe('Alle Dateien sind unverändert');
    expect(el.querySelector('.house-end:last-child [data-part="seal"]')).not.toBeNull();
    expect(labels()).toEqual(['Schließen', 'Prüfen']);
  });

  it('Prüfsummen prüfen breaks the way when a file differs', async () => {
    const el = await checked('mismatch');
    expect(el.querySelector('.house-head')!.textContent).toBe('Nicht alle Dateien stimmen');
    expect(el.querySelector('.house-break')).not.toBeNull();
  });
});

describe('the upload window', () => {
  const up = (state: 'open' | 'done') => ({ id: 'u1', path: HERE + '/Neu.txt', size: 3, offset: 3, state, rule: 'ask', chunk: 1 });
  async function uploading(start: () => Promise<never>) {
    vi.spyOn(ops, 'uploadStart').mockImplementation(start);
    await run('uploadFiles', [new File(['abc'], 'Neu.txt')], HERE);
    await settle();
    return body();
  }
  beforeEach(() => {
    Up.items = [];
    Up.job = null;
  });
  afterEach(() => { while (winStack.length) top().close(); });

  it('shows the way from this device to the folder and asks for files', async () => {
    run('upload');
    expect(top().house).toBe('route');
    const el = await body();
    expect(el.querySelector('.house-head')!.textContent).toBe('Dateien nach Fotos hochladen');
    expect(labels()).toEqual(['Schließen', 'Ordner wählen', 'Dateien wählen']);
  });

  it('follows the upload with the background, a cancel and the pause in its foot', async () => {
    const el = await uploading(() => new Promise(() => {}));
    expect(el.querySelector('.house-head')!.textContent).toBe('Wird hochgeladen');
    expect(el.querySelectorAll('.cu-row')).toHaveLength(1);
    expect(labels()).toEqual(['Im Hintergrund', 'Abbrechen', 'Anhalten']);
  });

  it('lands a seal once the files are up and asks for more', async () => {
    const el = await uploading(async () => up('done') as never);
    await nextTick();
    expect(el.querySelector('.house-head')!.textContent).toBe('Neu.txt hochgeladen');
    expect(el.querySelector('.house-end:last-child [data-part="seal"]')).not.toBeNull();
    expect(labels()).toEqual(['Schließen', 'Ordner wählen', 'Dateien wählen']);
    expect(toasts.filter((t) => t.kind === 'ok')).toHaveLength(0);
  });

  it('sends the files that failed again from its foot', async () => {
    const el = await uploading(() => Promise.reject(new Error('weg')));
    expect(labels()).toEqual(['Schließen', 'Wiederholen']);
    vi.spyOn(ops, 'uploadStart').mockResolvedValue(up('done'));
    press('Wiederholen');
    await vi.waitFor(() => expect(el.querySelector('.house-head')!.textContent).toBe('Neu.txt hochgeladen'));
  });
});

const GB = 2 ** 30;
async function onUnraid() {
  useUnraid().st = { available: true, write: true, spindownDelay: 45, shares: [], disks: [] } as never;
  useUser().me = { name: 'jdp', full: '', role: 'admin', home: '/home/jdp' };
  await nextTick();
}

describe('the gather window', () => {
  const plan: GatherPlan = {
    path: HERE, mode: 'gather', disk: 'disk2', files: 12, size: 30 * GB, moves: 4, move: 10 * GB, short: 0, cached: 0,
    devices: [{ device: 'disk1', now: 10 * GB, files: 4, after: 0, free: 90 * GB }, { device: 'disk2', now: 20 * GB, files: 8, after: 30 * GB, free: 50 * GB }],
    options: [{ disk: 'disk2', move: 10 * GB, short: 0 }],
  };
  async function opened() {
    await onUnraid();
    vi.spyOn(ops, 'gatherPlan').mockResolvedValue(plan);
    run('gather');
    await vi.waitFor(() => expect(st<{ plan: unknown }>().plan).not.toBeNull());
  }

  it('warns before it fetches a folder onto one disk and offers to do it', async () => {
    await opened();
    expect(top().house).toBe('warn');
    const el = await body();
    expect(el.querySelector('.house-head')!.textContent).toBe('Fotos auf Disk 2 holen?');
    expect(el.querySelector('.house-solo svg')).not.toBeNull();
    expect(labels()).toEqual(['Abbrechen', 'Auf Disk 2 holen']);
  });

  it('turns into the window that shows the files on their way from disk to disk', async () => {
    await opened();
    const w = await startsIn('Auf Disk 2 holen', 'gather');
    expect(w.props!.route).toMatchObject({ fromLabel: 'Disk 1', toLabel: 'Disk 2' });
  });
});

describe('Rechte wie Unraid setzen', () => {
  const scan = (over: Partial<PermsScan> = {}): PermsScan => ({ path: HERE, owner: 'jdp:jdp', files: 12, dirs: 2, wrong: 3, kept: [], ...over });
  async function opened(got: PermsScan) {
    await onUnraid();
    vi.spyOn(unraid, 'permsScan').mockResolvedValue(got);
    run('fixPerms');
    await vi.waitFor(() => expect(winStack).toHaveLength(1));
  }

  it('warns that it cannot be undone and asks once more before it sets the rights', async () => {
    await opened(scan());
    expect(top().house).toBe('warn');
    const el = await body();
    expect(el.querySelector('.house-head')!.textContent).toBe('Rechte in Fotos setzen?');
    const go = top().foot.find((f) => f.primary)!;
    expect(go).toMatchObject({ label: 'Rechte setzen', sure: 'Wirklich setzen?' });
    expect(go.tone).toBeUndefined();
  });

  it('only closes where the folder belongs to containers or the system', async () => {
    await opened(scan({ blocked: 'appdata' }));
    const el = await body();
    expect(el.querySelector('.house-head')!.textContent).toBe('Hier setzt CannonCommander keine Rechte');
    expect(labels()).toEqual(['Schließen']);
  });

  it('turns into the window that shows the rights going onto the folder', async () => {
    await opened(scan());
    const w = await startsIn('Rechte setzen', 'fixPerms');
    expect(w.props!.route).toMatchObject({ fromLabel: 'nobody:users', toLabel: 'Fotos' });
  });
});

describe('Ordner vergleichen', () => {
  const compared = (counts: Record<string, number>) => {
    const items = Object.entries(counts).flatMap(([state, n]) => Array.from({ length: n }, (_, i) => ({ rel: `${state}${i}`, name: `${state}${i}`, state, left: { dir: false, size: 1, mtime: '' }, right: { dir: false, size: 1, mtime: '' } })));
    vi.spyOn(tools, 'compare').mockResolvedValue({ items, counts } as never);
  };
  beforeEach(() => { usePanels().T(1).path = '/mnt/user/Backup'; });
  afterEach(() => { while (winStack.length) top().close(); });

  it('sets the two folders side by side and counts what differs', async () => {
    compared({ same: 4, newerL: 1, newerR: 2, onlyL: 3, onlyR: 1 });
    await compareDirs();
    expect(top().house).toBe('choice');
    const el = await body();
    expect(el.querySelector('.house-head')!.textContent).toBe('7 Unterschiede');
    const sides = [...el.querySelectorAll('.house-side')].map((s) => s.textContent);
    expect(sides).toEqual(['Fotos1 neuerer Eintrag3 Einträge nur hier', 'Backup2 neuere Einträge1 Eintrag nur hier']);
    expect(labels()).toEqual(['Schließen', 'Unterschiede markieren', 'Synchronisieren']);
  });

  it('says the folders are the same and only closes when nothing differs', async () => {
    compared({ same: 4 });
    await compareDirs();
    const el = await body();
    expect(el.querySelector('.house-head')!.textContent).toBe('Beide Ordner sind gleich');
    expect(labels()).toEqual(['Schließen']);
  });
});
