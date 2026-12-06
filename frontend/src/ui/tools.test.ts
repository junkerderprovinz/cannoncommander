import { createPinia, setActivePinia } from 'pinia';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Job, ops } from '@/api/ops';
import { prefs } from '@/core/prefs';
import { toasts } from '@/core/toast';
import { win, winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import jobsDe from '@/features/jobs/de.json';
import jobsEn from '@/features/jobs/en.json';
import { useJobs } from '@/stores/jobs';
import { startJob } from './tools';

beforeAll(() => addMessages('jobs', { de: jobsDe, en: jobsEn }));
const asking = () => win({ title: 'Verpacken', body: 'form', foot: [] });

const job = (over: Partial<Job> = {}): Job => ({
  id: 'p1', kind: 'pack', owner: 'jdp', state: 'running', position: 0, name: 'Urlaub', count: 1, dest: '/mnt/user/archiv', totalBytes: 10, doneBytes: 0,
  totalFiles: 2, doneFiles: 0, rate: 0, left: null, cap: 0, waitForParity: false, failedItems: 0, createdAt: '2026-11-20T09:30:00Z', ...over,
});

beforeEach(() => {
  setActivePinia(createPinia());
  winStack.splice(0);
  toasts.splice(0);
  vi.restoreAllMocks();
  Object.assign(prefs, { keepJobWindow: false, quietToasts: false });
  vi.spyOn(ops, 'startJob').mockResolvedValue(job());
});

describe('a job a tool starts', () => {
  it('shows in the window that asked for it', async () => {
    const w = asking();
    await startJob(w, 'pack', {}, () => {});
    expect(winStack).toEqual([w]);
    expect(w.props).toMatchObject({ id: 'p1' });
  });

  it('says nothing in the corner as it starts', async () => {
    await startJob(asking(), 'pack', {}, () => {});
    expect(toasts).toHaveLength(0);
  });

  it('hands the finished job on once it is through', async () => {
    const done = vi.fn();
    await startJob(asking(), 'pack', {}, done);
    useJobs().upsert(job({ state: 'done' }));
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1', state: 'done' }));
  });

  it('leaves a failure to its window, which stays open with it', async () => {
    await startJob(asking(), 'pack', {}, () => {});
    useJobs().upsert(job({ state: 'failed', error: 'kein Platz' }));
    expect(winStack).toHaveLength(1);
    expect(toasts).toHaveLength(0);
  });

  it('reports a failure once it runs in the background', async () => {
    await startJob(asking(), 'pack', {}, () => {});
    winStack[0]!.close();
    useJobs().upsert(job({ state: 'failed', error: 'kein Platz' }));
    expect(toasts.map((t) => t.kind)).toEqual(['fault']);
  });

  it('closes the window that asked when the server turns it down', async () => {
    vi.spyOn(ops, 'startJob').mockRejectedValue(new Error('Kein Platz'));
    const w = asking();
    expect(await startJob(w, 'pack', {}, () => {})).toBeNull();
    expect(winStack).toHaveLength(0);
    expect(toasts.map((t) => t.text)).toEqual(['Kein Platz']);
  });
});
