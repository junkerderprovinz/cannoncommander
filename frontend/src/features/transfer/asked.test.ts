import { createPinia, setActivePinia } from 'pinia';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item } from '@/api/client';
import { type Job, ops, type Preflight } from '@/api/ops';
import { type PathUser, usedby } from '@/api/usedby';
import { run } from '@/core/actions';
import { host } from '@/core/host';
import { winStack } from '@/core/windows';
import { loadFeatures } from '@/features';
import { registerFileActions } from '@/files/actions';
import { setLanguage } from '@/i18n';
import { useListing } from '@/stores/listing';
import { usePanels } from '@/stores/panels';

const HERE = '/mnt/disk1/Fotos';
const THERE = '/mnt/user/Backup';
const item = (name: string, dir = false): Item => ({ name, dir, size: 1, time: 0, mode: '0664', owner: 'jdp', group: 'jdp' });
const preflight = (more: Partial<Preflight> = {}): Preflight => ({ dest: THERE, count: 1, bytes: 1, files: 1, conflicts: [], same: [], sameDevice: false, big: false, parityBusy: false, ...more });
const started = { id: 'j7', kind: 'copy', owner: 'jdp', state: 'running', position: 0, name: 'Brief.txt', count: 1, dest: THERE, totalBytes: 1, doneBytes: 0,
  totalFiles: 1, doneFiles: 0, rate: 0, left: null, cap: 0, waitForParity: false, failedItems: 0, createdAt: '2026-11-20T09:30:00Z' } as Job;
const top = () => winStack.at(-1)!;
function press(label: string) {
  const w = top(), f = w.foot.find((b) => b.label === label)!;
  if (!f.run || f.run(w.el!) !== false) w.close();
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
  winStack.splice(0);
  vi.restoreAllMocks();
  F.T().path = HERE;
  F.T().marked = new Set(['Brief.txt']);
  listing.lists.set(HERE, { path: HERE, items: [item('Brief.txt')] });
  listing.lists.set(THERE, { path: THERE, items: [] });
  listing.lists.set('/mnt/user/Fotos', { path: '/mnt/user/Fotos', items: [item('Brief.txt')] });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const path = new URL(url, 'http://cc.test').searchParams.get('path');
    return new Response(null, { status: path && !useListing().lists.has(path) ? 404 : 304 });
  }));
  vi.spyOn(ops, 'startJob').mockResolvedValue(started);
});

describe('a window that asks before a copy', () => {
  it('turns into the window that shows the copy once it starts', async () => {
    vi.spyOn(ops, 'preflight').mockResolvedValue(preflight());
    run('copy');
    const w = top();
    (w.props!.st as { dest: string }).dest = THERE;
    press('Kopieren');
    await vi.waitFor(() => expect(w.props).toMatchObject({ id: 'j7' }));
    expect(winStack).toEqual([w]);
  });

  it('about the same file on a disk and a share turns into the window that shows the safe copy', async () => {
    const trap = { device: 'disk1', count: 1, size: 1, files: [], targets: [{ disk: 'disk2', free: 100 }] };
    vi.spyOn(ops, 'preflight').mockResolvedValueOnce(preflight({ unraid: { trap, linkable: false, wakes: [] } })).mockResolvedValue(preflight());
    await usePanels().transfer('copy', [{ name: 'Brief.txt' } as never], THERE, HERE);
    const w = top();
    expect(w.title).toBe('Dieselbe Datei');
    (w.props!.st as { way: string }).way = 'share';
    await new Promise((r) => setTimeout(r, 0));
    press(w.foot.find((f) => f.primary)!.label!);
    await vi.waitFor(() => expect(w.props).toMatchObject({ id: 'j7' }));
    expect(winStack).toEqual([w]);
  });
});

describe('the questions before a copy', () => {
  const asks = async (pf: Partial<Preflight>) => {
    vi.spyOn(ops, 'preflight').mockResolvedValue(preflight(pf));
    void usePanels().transfer('copy', [{ name: 'Brief.txt' } as never], THERE, HERE);
    await vi.waitFor(() => expect(winStack.length).toBeGreaterThan(0));
    return top();
  };
  const labels = () => top().foot.filter((f) => f.label).map((f) => f.label);

  it('asks about the parity check with its picture, now or after it', async () => {
    const w = await asks({ parityBusy: true, bytes: 2 ** 30 });
    expect(w.house).toBe('scene');
    expect(w.props).toMatchObject({ head: 'Jetzt kopieren oder danach?' });
    expect(w.props!.art).toContain('<svg');
    expect(labels()).toEqual(['Danach', 'Jetzt']);
  });

  it('warns that the copy of a hard link is no link, and offers the link', async () => {
    const links = { count: 1, extra: 2048, files: [{ path: 'Filme/Abend.mkv', size: 2048, others: ['/mnt/user/Archiv/Abend.mkv'] }] };
    const w = await asks({ unraid: { links, linkable: true, wakes: [] } as never });
    expect(w.house).toBe('warn');
    expect(labels()).toEqual(['Abbrechen', 'Als harten Link anlegen', 'Trotzdem kopieren']);
    expect(w.foot.find((f) => f.primary)!.label).toBe('Trotzdem kopieren');
  });

  it('warns about the same file on a disk and a share in the warning frame', async () => {
    const trap = { device: 'disk1', count: 1, size: 1, files: [], targets: [{ disk: 'disk2', free: 100 }] };
    const w = await asks({ unraid: { trap, linkable: false, wakes: [] } });
    expect(w).toMatchObject({ title: 'Dieselbe Datei', house: 'warn' });
  });
});

describe('a move without its window', () => {
  const plex: PathUser = { kind: 'container', name: 'plex', state: 'running', at: '/config', holds: true };
  const move = (users: PathUser[]) => {
    vi.spyOn(usedby, 'of').mockResolvedValue({ [`${HERE}/Brief.txt`]: users });
    vi.spyOn(ops, 'preflight').mockResolvedValue(preflight());
    void usePanels().transfer('move', [{ name: 'Brief.txt' } as never], THERE, HERE);
  };

  it('asks first when a container uses all of what it takes away', async () => {
    move([plex]);
    await vi.waitFor(() => expect(winStack).toHaveLength(1));
    expect(top().props).toMatchObject({ head: 'Brief.txt trotzdem verschieben?', users: [plex] });
    expect(ops.startJob).not.toHaveBeenCalled();
    press('Verschieben');
    await vi.waitFor(() => expect(ops.startJob).toHaveBeenCalled());
  });

  it('stays where it is when the question is put away', async () => {
    move([plex]);
    await vi.waitFor(() => expect(winStack).toHaveLength(1));
    top().close();
    await new Promise((r) => setTimeout(r, 0));
    expect(ops.preflight).not.toHaveBeenCalled();
    expect(ops.startJob).not.toHaveBeenCalled();
  });

  it('moves what a container only sees inside without asking', async () => {
    move([{ ...plex, holds: undefined }]);
    await vi.waitFor(() => expect(ops.startJob).toHaveBeenCalled());
  });
});

describe('a question on the way to a copy', () => {
  const side = { path: '', dir: false, size: 1, mtime: '2026-04-16T13:18:00Z' };
  const settle = () => new Promise((r) => setTimeout(r, 0));
  const waitingStart = () => {
    let go!: (j: Job) => void;
    vi.spyOn(ops, 'startJob').mockReturnValue(new Promise((r) => { go = r; }));
    return (j: Job) => go(j);
  };
  const fromWindow = () => {
    run('copy');
    const w = top();
    (w.props!.st as { dest: string }).dest = THERE;
    press('Kopieren');
    return w;
  };

  it('stays in front until the copy has started, so the window under it never shows in between', async () => {
    const start = waitingStart();
    vi.spyOn(ops, 'preflight').mockResolvedValue(preflight({ conflicts: [{ key: 'Brief.txt', source: side, target: side }] }));
    const w = fromWindow();
    await vi.waitFor(() => expect(top().title).toBe('Konflikte'));
    press('Ersetzen');
    await settle();
    expect(top().title).toBe('Konflikte');
    expect(top().foot.filter((f) => f.label).every((f) => f.disabled)).toBe(true);
    start(started);
    await vi.waitFor(() => expect(winStack).toEqual([w]));
    expect(w.props).toMatchObject({ id: 'j7' });
  });

  it('keeps showing the name it answered while the copy starts', async () => {
    waitingStart();
    vi.spyOn(ops, 'preflight').mockResolvedValue(preflight({ conflicts: [{ key: 'Brief.txt', source: side, target: side }] }));
    fromWindow();
    await vi.waitFor(() => expect(top().title).toBe('Konflikte'));
    press('Ersetzen');
    await settle();
    const { conflicts, st } = top().props as { conflicts: { key: string }[]; st: { at: number } };
    expect(conflicts[st.at]?.key).toBe('Brief.txt');
  });

  it('about the parity check stays in front until the copy has started', async () => {
    const start = waitingStart();
    vi.spyOn(ops, 'preflight').mockResolvedValue(preflight({ parityBusy: true }));
    const w = fromWindow();
    await vi.waitFor(() => expect(top().title).not.toBe(w.title));
    const asked = top();
    press('Jetzt');
    await settle();
    expect(top()).toBe(asked);
    start(started);
    await vi.waitFor(() => expect(winStack).toEqual([w]));
  });

  it('goes away with the copy window when the start fails', async () => {
    vi.spyOn(ops, 'startJob').mockRejectedValue(new Error('kaputt'));
    vi.spyOn(ops, 'preflight').mockResolvedValue(preflight({ conflicts: [{ key: 'Brief.txt', source: side, target: side }] }));
    fromWindow();
    await vi.waitFor(() => expect(top().title).toBe('Konflikte'));
    press('Ersetzen');
    await vi.waitFor(() => expect(winStack).toHaveLength(0));
  });
});
