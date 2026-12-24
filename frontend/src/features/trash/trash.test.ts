import { createPinia, setActivePinia } from 'pinia';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Job, ops, type TrashItem } from '@/api/ops';
import { type PathUser, usedby } from '@/api/usedby';
import { prefs } from '@/core/prefs';
import { toasts } from '@/core/toast';
import { type WinEntry, winStack } from '@/core/windows';
import type { Entry } from '@/files/entries';
import { addMessages } from '@/i18n';
import jobsDe from '@/features/jobs/de.json';
import jobsEn from '@/features/jobs/en.json';
import { useJobs } from '@/stores/jobs';
import de from './de.json';
import en from './en.json';
import { deleteItems, purge } from './trash';

beforeAll(() => {
  addMessages('trash', { de, en });
  addMessages('jobs', { de: jobsDe, en: jobsEn });
});

const running: Job = {
  id: 't1', kind: 'trash', owner: 'jdp', state: 'running', position: 0, name: 'a.txt', count: 1, totalBytes: 0, doneBytes: 0,
  totalFiles: 1, doneFiles: 0, rate: 0, left: null, cap: 0, waitForParity: false, failedItems: 0, createdAt: '2026-11-20T09:30:00Z',
};

beforeEach(() => {
  setActivePinia(createPinia());
  winStack.splice(0);
  toasts.splice(0);
  vi.restoreAllMocks();
  vi.spyOn(usedby, 'of').mockResolvedValue({});
  Object.assign(prefs, { confirmDelete: true, trash: true, keepJobWindow: false, quietToasts: false });
});

const settle = () => new Promise((r) => setTimeout(r, 0));
// The panels read their folders as they come up, which this test has no server for; only what the delete says counts.
const said = () => toasts.filter((t) => t.kind === 'ok');
async function deleteUnasked() {
  prefs.confirmDelete = false;
  vi.spyOn(ops, 'startJob').mockResolvedValue(running);
  vi.spyOn(ops, 'trash').mockResolvedValue({ items: [], days: 30 } as never);
  deleteItems([{ name: 'a.txt' } as Entry], '/mnt/user/dokumente');
  await settle();
}

describe('a delete that asks nothing first', () => {
  const plex: PathUser = { kind: 'container', name: 'plex', state: 'running', at: '/config', holds: true };
  const unasked = (users: PathUser[]) => {
    prefs.confirmDelete = false;
    vi.spyOn(usedby, 'of').mockResolvedValue({ '/mnt/user/appdata/plex': users });
    const started = vi.spyOn(ops, 'startJob').mockResolvedValue(running);
    deleteItems([{ name: 'plex', dir: true } as Entry], '/mnt/user/appdata');
    return started;
  };

  it('still asks when a container uses all of what it deletes', async () => {
    const started = unasked([plex]);
    await settle();
    expect(started).not.toHaveBeenCalled();
    expect(winStack.at(-1)!.props).toMatchObject({ head: 'plex in den Papierkorb legen?', users: [plex] });
  });

  it('goes ahead when a container only sees something inside it', async () => {
    const started = unasked([{ ...plex, holds: undefined }]);
    await settle();
    expect(started).toHaveBeenCalled();
  });
});

describe('the delete window', () => {
  const ask = (forever = false) => {
    vi.spyOn(ops, 'startJob').mockResolvedValue(running);
    deleteItems([{ name: 'a.txt', size: 1024 } as Entry, { name: 'b.txt', size: 1024 } as Entry], '/mnt/user/dokumente', { forever });
    return winStack.at(-1)!;
  };
  const button = (w: WinEntry, label: string) => w.foot.find((f) => f.label === label)!;
  const route = (w: WinEntry) => (w.props as { route: { fromLabel: string; toLabel: string } }).route;

  it('shows the way from the folder to the trash and leads with the trash', () => {
    const w = ask();
    expect(w.house).toBe('route');
    expect(w.props).toMatchObject({ head: '2 Objekte in den Papierkorb legen?', sub: '2 KB, landet im Papierkorb und bleibt 30 Tage wiederherstellbar' });
    expect(route(w)).toMatchObject({ fromLabel: 'dokumente', toLabel: 'Papierkorb' });
    expect(w.foot.map((f) => f.label)).toEqual(['Abbrechen', 'Endgültig löschen', 'In den Papierkorb']);
    expect(w.foot.find((f) => f.primary)!.label).toBe('In den Papierkorb');
  });

  it('names the containers that use what it deletes once the server says, without waiting for it', async () => {
    let answer!: (users: Record<string, PathUser[]>) => void;
    const asked = vi.spyOn(usedby, 'of').mockReturnValue(new Promise((r) => { answer = r; }));
    const w = ask();
    expect(asked).toHaveBeenCalledWith(['/mnt/user/dokumente/a.txt', '/mnt/user/dokumente/b.txt']);
    expect(w.props).not.toHaveProperty('users');
    const paperless: PathUser = { kind: 'container', name: 'paperless', state: 'running', at: '/consume/a.txt' };
    answer({ '/mnt/user/dokumente/a.txt': [paperless] });
    await settle();
    expect(w.props).toMatchObject({ users: [paperless] });
  });

  it('wants a second click to delete for good, and never shows a red button', () => {
    const w = ask();
    expect(button(w, 'Endgültig löschen')).toMatchObject({ sure: 'Wirklich löschen?' });
    expect(button(w, 'Endgültig löschen').primary).toBeFalsy();
    expect(w.foot.some((f) => f.tone === 'danger')).toBe(false);
  });

  it('shows the way into nothing while the question for good stands', () => {
    const w = ask(), forever = button(w, 'Endgültig löschen');
    forever.onArm!(true);
    expect(route(w).toLabel).toBe('Endgültig weg');
    expect(w.props).toMatchObject({ head: '2 Objekte endgültig löschen?' });
    forever.onArm!(false);
    expect(route(w).toLabel).toBe('Papierkorb');
  });

  it('asks for good with Umschalt+Entf, and still offers the trash first', () => {
    const w = ask(true);
    expect(w.props).toMatchObject({ head: '2 Objekte endgültig löschen?', sub: '2 KB, ist danach endgültig weg' });
    expect(route(w).toLabel).toBe('Endgültig weg');
    expect(w.foot.find((f) => f.primary)!.label).toBe('In den Papierkorb');
  });

  it('stays after the confirm and shows the job it started on its way', async () => {
    const w = ask(), go = w.foot.find((f) => f.primary)!;
    expect(go.run!(w.el!)).toBe(false);
    await settle();
    expect(winStack).toEqual([w]);
    expect(w.props).toMatchObject({ id: 't1' });
    expect(route(w).toLabel).toBe('Papierkorb');
  });

  it('deletes for good on the way into nothing', async () => {
    const w = ask(), start = vi.mocked(ops.startJob);
    expect(button(w, 'Endgültig löschen').run!(w.el!)).toBe(false);
    await settle();
    expect(start.mock.calls[0]![0]).toMatchObject({ kind: 'delete' });
    expect(route(w).toLabel).toBe('Endgültig weg');
  });

  it('offers nothing but the delete for good while the trash is switched off', async () => {
    prefs.trash = false;
    const w = ask();
    expect(w.props).toMatchObject({ head: '2 Objekte endgültig löschen?', sub: '2 KB, ist danach endgültig weg' });
    expect(route(w).toLabel).toBe('Endgültig weg');
    expect(w.foot.map((f) => f.label)).toEqual(['Abbrechen', 'Endgültig löschen']);
    const go = w.foot.find((f) => f.primary)!;
    expect(go).toMatchObject({ label: 'Endgültig löschen', sure: 'Wirklich löschen?' });
    go.run!(w.el!);
    await settle();
    expect(vi.mocked(ops.startJob).mock.calls[0]![0]).toMatchObject({ kind: 'delete' });
  });
});

describe('a delete that asks nothing first', () => {
  it('shows its job in a window of its own', async () => {
    await deleteUnasked();
    expect(winStack).toHaveLength(1);
    expect(winStack[0]).toMatchObject({ title: 'Löschen', house: 'route', props: { id: 't1', route: { fromLabel: 'dokumente', toLabel: 'Papierkorb' } } });
    expect(said()).toHaveLength(0);
  });

  it('offers the undo in the corner once its window has closed by itself', async () => {
    await deleteUnasked();
    useJobs().upsert({ ...running, state: 'done', undo: 'u1' });
    expect(winStack).toHaveLength(0);
    expect(said().map((t) => [t.text, t.act?.label])).toEqual([['a.txt im Papierkorb', 'Rückgängig']]);
  });

  it('leaves how it went to a window that stays open', async () => {
    prefs.keepJobWindow = true;
    await deleteUnasked();
    useJobs().upsert({ ...running, state: 'done', undo: 'u1' });
    expect(winStack).toHaveLength(1);
    expect(said()).toHaveLength(0);
  });

  it('shows the delete for good, where the drive has no trash, in a window too', async () => {
    await deleteUnasked();
    vi.spyOn(ops, 'job').mockResolvedValue({ ...running, items: [{ path: '/mnt/user/dokumente/a.txt', name: 'a.txt', state: 'failed', errorCode: 'noSystemTrash' }] } as never);
    useJobs().upsert({ ...running, state: 'failed', error: 'no trash' });
    await vi.waitFor(() => expect(winStack.at(-1)!.title).toBe('Kein Papierkorb auf diesem Laufwerk'));
    vi.spyOn(ops, 'startJob').mockResolvedValue({ ...running, id: 't2', kind: 'delete' });
    const ask = winStack.at(-1)!, verb = ask.foot.find((f) => f.primary)!;
    if (verb.run!(ask.el!) !== false) ask.close();
    await vi.waitFor(() => expect(winStack.at(-1)!.props).toMatchObject({ id: 't2' }));
    expect(winStack.at(-1)!.title).toBe('Löschen');
  });
});

describe('emptying the trash', () => {
  it('asks in a house window and wants the empty confirmed by a second click', () => {
    purge([{ name: 'a.txt', size: 1024 } as TrashItem, { name: 'b.txt', size: 2048 } as TrashItem], true);
    const w = winStack.at(-1)!, go = w.foot.find((f) => f.primary)!;
    expect(w.house).toBe('scene');
    expect(w.props).toMatchObject({ head: 'Papierkorb leeren?' });
    expect(go.sure).toBe('Wirklich leeren?');
  });
});

describe('removing entries from the trash for good', () => {
  it('asks in a house window of its own about the one entry, and wants the delete confirmed by a second click', () => {
    purge([{ name: 'a.txt', size: 1024 } as TrashItem]);
    const w = winStack.at(-1)!, go = w.foot.find((f) => f.primary)!;
    expect(w.house).toBe('scene');
    expect(w.props).toMatchObject({ head: 'a.txt endgültig löschen?', sub: '1 Objekt, 1 KB. Danach ist es weg und lässt sich nicht wiederherstellen.' });
    expect(w.props!.art).toContain('data-part="gone"');
    expect(go.sure).toBe('Wirklich löschen?');
  });
});
