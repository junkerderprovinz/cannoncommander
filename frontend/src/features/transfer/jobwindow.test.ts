import { createPinia, setActivePinia } from 'pinia';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Job, ops, type Preflight } from '@/api/ops';
import { prefs } from '@/core/prefs';
import { toasts } from '@/core/toast';
import { win, winStack } from '@/core/windows';
import type { Entry } from '@/files/entries';
import { addMessages } from '@/i18n';
import jobsDe from '@/features/jobs/de.json';
import jobsEn from '@/features/jobs/en.json';
import { useJobs } from '@/stores/jobs';
import de from './de.json';
import en from './en.json';
import { transfer } from './index';

beforeAll(() => {
  addMessages('transfer', { de, en });
  addMessages('jobs', { de: jobsDe, en: jobsEn });
});

const preflight: Preflight = { dest: '/mnt/user/backups', count: 1, bytes: 10, files: 2, conflicts: [], same: [], sameDevice: false, big: false, parityBusy: false };
const job = (over: Partial<Job> = {}): Job => ({
  id: 'j2', kind: 'move', owner: 'jdp', state: 'running', position: 0, name: 'album', count: 1, dest: '/mnt/user/backups', totalBytes: 10, doneBytes: 0,
  totalFiles: 2, doneFiles: 0, rate: 0, left: null, cap: 0, waitForParity: false, failedItems: 0, createdAt: '2026-11-20T09:30:00Z', ...over,
});
const album = { name: 'album', dir: true } as Entry;
const move = { kind: 'move' as const, items: [album], dest: '/mnt/user/backups', from: '/mnt/user/fotos' };

beforeEach(() => {
  setActivePinia(createPinia());
  winStack.splice(0);
  toasts.splice(0);
  vi.restoreAllMocks();
  prefs.keepJobWindow = false;
  prefs.quietToasts = false;
  vi.spyOn(ops, 'preflight').mockResolvedValue(preflight);
  vi.spyOn(ops, 'startJob').mockResolvedValue(job());
});

describe('a copy or move', () => {
  it('pasted or dropped, shows its job on its way in a window named after what it does', async () => {
    await transfer(move);
    expect(winStack).toHaveLength(1);
    expect(winStack[0]).toMatchObject({ title: 'Verschieben', house: 'route', props: { id: 'j2', route: { fromLabel: 'fotos', toLabel: 'backups' } } });
  });

  it('shows its job in the window that asked for it', async () => {
    const w = win({ title: 'Verschieben', body: 'form', foot: [] });
    await transfer({ ...move, win: w });
    expect(winStack).toEqual([w]);
    expect(w.props).toMatchObject({ id: 'j2' });
  });

  it('says nothing in the corner while its window shows it', async () => {
    await transfer(move);
    expect(toasts).toHaveLength(0);
  });

  it('reports how it went, with the undo, once its window has closed by itself', async () => {
    await transfer(move);
    useJobs().upsert(job({ state: 'done', doneFiles: 2, undo: 'u1' }));
    expect(winStack).toHaveLength(0);
    expect(toasts.map((t) => [t.text, t.act?.label])).toEqual([['Verschoben: album nach backups', 'Rückgängig']]);
  });

  it('leaves how it went to the window that stays open', async () => {
    prefs.keepJobWindow = true;
    await transfer(move);
    useJobs().upsert(job({ state: 'done', doneFiles: 2, undo: 'u1' }));
    expect(winStack).toHaveLength(1);
    expect(toasts).toHaveLength(0);
  });

  it('leaves a failure to its window, which stays open with it', async () => {
    await transfer(move);
    useJobs().upsert(job({ state: 'failed', error: 'kein Platz' }));
    await new Promise((r) => setTimeout(r, 0));
    expect(winStack).toHaveLength(1);
    expect(toasts).toHaveLength(0);
  });

  it('reports a failure once it runs in the background', async () => {
    await transfer(move);
    winStack[0]!.close();
    useJobs().upsert(job({ state: 'failed', error: 'kein Platz' }));
    await vi.waitFor(() => expect(toasts.map((t) => t.kind)).toEqual(['fault']));
  });
});
