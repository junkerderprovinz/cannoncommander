import { createPinia, setActivePinia } from 'pinia';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Job, ops, type TrashItem } from '@/api/ops';
import { prefs } from '@/core/prefs';
import { toasts } from '@/core/toast';
import { winStack } from '@/core/windows';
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

describe('the delete window', () => {
  it('stays after the confirm and shows the job it started', async () => {
    vi.spyOn(ops, 'startJob').mockResolvedValue(running);
    vi.spyOn(ops, 'trash').mockResolvedValue({ items: [], days: 30 } as never);
    deleteItems([{ name: 'a.txt' } as Entry], '/mnt/user/dokumente');
    const w = winStack.at(-1)!, go = w.foot.find((f) => f.primary)!;
    expect(go.run!(w.el!)).toBe(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(winStack).toEqual([w]);
    expect(w.props).toMatchObject({ id: 't1' });
  });
});

describe('a delete that asks nothing first', () => {
  it('shows its job in a window of its own', async () => {
    await deleteUnasked();
    expect(winStack).toHaveLength(1);
    expect(winStack[0]).toMatchObject({ title: 'Löschen', props: { id: 't1', from: '/mnt/user/dokumente' } });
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
