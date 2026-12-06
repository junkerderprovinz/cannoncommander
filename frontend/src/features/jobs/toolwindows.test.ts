import { createPinia, setActivePinia } from 'pinia';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Component, createApp, nextTick } from 'vue';
import type { Item } from '@/api/client';
import { type Job, ops } from '@/api/ops';
import { run } from '@/core/actions';
import { host } from '@/core/host';
import { prefs } from '@/core/prefs';
import { toasts } from '@/core/toast';
import { win, winStack } from '@/core/windows';
import { loadFeatures } from '@/features';
import { startSync } from '@/features/compare/sync';
import { registerFileActions } from '@/files/actions';
import { setLanguage } from '@/i18n';
import { useJobs } from '@/stores/jobs';
import { useListing } from '@/stores/listing';
import { usePanels } from '@/stores/panels';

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
  it('Verpacken turns into the window that shows the packing', async () => {
    pick('Urlaub.jpg');
    run('pack');
    st<{ file: string }>().file = 'Urlaub.zip';
    await startsIn('Verpacken', 'pack');
  });

  it('Entpacken turns into the window that shows the unpacking', async () => {
    pick('Urlaub.zip');
    run('unpack');
    st<{ ok: boolean }>().ok = true;
    await startsIn('Entpacken', 'unpack');
  });

  it('Datei teilen turns into the window that shows the split', async () => {
    pick('Urlaub.jpg');
    run('split');
    Object.assign(st<object>(), { count: 3, ok: true });
    await startsIn('Datei teilen', 'split');
  });

  it('Zusammenfügen turns into the window that shows the combining', async () => {
    pick('Film.mkv.001');
    run('combine');
    st<{ ok: boolean }>().ok = true;
    await startsIn('Zusammenfügen', 'combine');
  });

  it('Von Adresse laden turns into the window that shows the download', async () => {
    run('fetchUrl');
    Object.assign(st<object>(), { url: 'https://example.org/Urlaub.jpg', name: 'Urlaub.jpg' });
    await startsIn('Laden', 'fetchUrl');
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

// The body as the window draws it, so its layout can be looked at.
async function body() {
  const w = top(), host = document.body.appendChild(document.createElement('div'));
  createApp(w.body as Component, w.props).mount(host);
  for (let i = 0; i < 3; i++) await nextTick();
  return host;
}
// Two rows stand side by side in a group of two columns unless one of them spans both.
const sameRow = (el: Element, a: string, b: string) => {
  const [ra, rb] = [a, b].map((s) => el.querySelector(s)!.closest('.glim-field-row')!);
  const group = ra.parentElement!;
  return group === rb.parentElement && group.style.getPropertyValue('--field-columns') === '2' && ![ra, rb].some((r) => r.classList.contains('glim-field-row--wide'));
};

describe('the pack and unpack windows', () => {
  it('Entpacken opens wide with one line about the archive and no section headings', async () => {
    pick('Urlaub.zip');
    run('unpack');
    expect(top().wide).toBe(true);
    const el = await body();
    expect(el.querySelector('.glim-subcard-title')).toBeNull();
    expect(el.querySelector('.xsheet')!.textContent).toContain('Urlaub.zip');
    expect(sameRow(el, '#x-own', '#x-clash')).toBe(true);
  });

  it('Verpacken opens wide with one line about what it packs and no section headings', async () => {
    pick('Urlaub.jpg');
    run('pack');
    expect(top().wide).toBe(true);
    const el = await body();
    expect(el.querySelector('.glim-subcard-title')).toBeNull();
    expect(el.querySelector('.xsheet')!.textContent).toContain('Urlaub.jpg');
    expect(sameRow(el, '#k-fmt', '#k-level')).toBe(true);
    expect(sameRow(el, '#k-name', '#k-pw')).toBe(true);
  });
});

describe('the archive test', () => {
  it('keeps its own window with its rows and opens no other', async () => {
    const started = vi.spyOn(ops, 'startJob').mockResolvedValue(job('testArchive'));
    pick('Urlaub.zip');
    run('testArchive');
    const w = top();
    await vi.waitFor(() => expect(started).toHaveBeenCalled());
    await settle();
    expect(winStack).toEqual([w]);
    expect(w.props).toHaveProperty('st');
    expect(toasts.filter((t) => t.kind === 'ok')).toHaveLength(0);
  });
});
