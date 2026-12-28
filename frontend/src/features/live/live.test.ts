import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Listing, writes } from '@/api/client';
import { type Job, ops } from '@/api/ops';
import type { ServerEvent } from '@/api/sse';
import { win, winStack } from '@/core/windows';
import { useJobs } from '@/stores/jobs';
import { useListing } from '@/stores/listing';
import { usePanels } from '@/stores/panels';
import setup from './index';

// The stores of every test listen on the event stream for good, so each test gets a stream of its own.
const handlers = vi.hoisted(() => new Map<string, Set<(e: ServerEvent) => void>>());
vi.mock('@/api/sse', async (original) => ({
  ...(await original<typeof import('@/api/sse')>()),
  watch: vi.fn(),
  on: (type: string, fn: (e: ServerEvent) => void) => {
    handlers.set(type, (handlers.get(type) ?? new Set()).add(fn));
    return () => handlers.get(type)?.delete(fn);
  },
}));
const emit = (e: ServerEvent) => handlers.get(e.type)?.forEach((fn) => fn(e));

const NET = '/V/ablage', DESK = '/C/Users/jdp/Desktop';
let disk: Record<string, string[]>;
const listing = (path: string): Listing => ({
  path, etag: disk[path]!.join(','), items: disk[path]!.map((name) => ({ name, dir: false, size: 1, time: 0, mode: '0664', owner: 'jdp', group: 'jdp' })),
});
const names = (path: string) => useListing().lists.get(path)?.items.map((k) => k.name);
const settle = () => new Promise((r) => setTimeout(r, 0));
const job = (over: Partial<Job> = {}): Job => ({
  id: 'm1', kind: 'move', owner: 'jdp', state: 'running', position: 0, name: 'a.bin', count: 1, dest: DESK, totalBytes: 10, doneBytes: 0,
  totalFiles: 1, doneFiles: 0, rate: 0, left: null, cap: 0, waitForParity: false, failedItems: 0, createdAt: '2026-12-28T00:00:00Z', ...over,
});

beforeEach(async () => {
  handlers.clear();
  setActivePinia(createPinia());
  winStack.splice(0);
  vi.restoreAllMocks();
  disk = { [NET]: ['a.bin', 'b.bin'], [DESK]: [] };
  vi.spyOn(api, 'fsList').mockImplementation(async (path) => listing(path));
  vi.spyOn(api, 'fsTree').mockImplementation(async (path) => ({ path, items: [] }));
  const F = usePanels();
  F.T(0).path = NET;
  F.T(1).path = DESK;
  await Promise.all([useListing().load(NET), useListing().load(DESK)]);
});
afterEach(() => vi.useRealTimers());

describe('live refresh', () => {
  it('shows what its own move did in both folders when the job ends, though a window is still open', async () => {
    setup();
    vi.spyOn(ops, 'startJob').mockResolvedValue(job());
    await useJobs().start({ kind: 'move', params: { sources: [`${NET}/a.bin`], dest: DESK } });
    // The job ran for a while, and its window stays open after the end.
    writes.at = 0;
    win({ title: 'Verschieben', body: 'form', foot: [] });
    disk = { [NET]: ['b.bin'], [DESK]: ['a.bin'] };
    emit({ type: 'job.done', data: job({ state: 'done', doneFiles: 1, doneBytes: 10 }) });
    // The watcher hears of the last steps a moment after the job said it is done.
    emit({ type: 'fs.changed', topic: `fs:${NET}`, data: { path: NET, paths: [NET], removed: ['a.bin'] } });
    emit({ type: 'fs.changed', topic: `fs:${DESK}`, data: { path: DESK, paths: [DESK], names: ['a.bin'] } });
    await settle();
    expect(names(NET)).toEqual(['b.bin']);
    expect(names(DESK)).toEqual(['a.bin']);
  });

  it('shows what its own move did when the job was through before the answer to its start came', async () => {
    setup();
    let answer = (_j: Job) => {};
    vi.spyOn(ops, 'startJob').mockReturnValue(new Promise((r) => { answer = r; }));
    const started = useJobs().start({ kind: 'move', params: { sources: [`${NET}/a.bin`], dest: DESK } });
    writes.at = 0;
    win({ title: 'Verschieben', body: 'form', foot: [] });
    disk = { [NET]: ['b.bin'], [DESK]: ['a.bin'] };
    emit({ type: 'job.created', data: job({ id: 'm2' }) });
    emit({ type: 'job.done', data: job({ id: 'm2', state: 'done', doneFiles: 1, doneBytes: 10 }) });
    answer(job({ id: 'm2' }));
    await started;
    await settle();
    expect(names(NET)).toEqual(['b.bin']);
    expect(names(DESK)).toEqual(['a.bin']);
  });

  it('holds a change another program made while a window is open and shows it once the window closes', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'setTimeout'] });
    setup();
    writes.at = 0;
    const w = win({ title: 'Eigenschaften', body: 'form', foot: [] });
    disk = { ...disk, [DESK]: ['notes.txt'] };
    emit({ type: 'fs.changed', topic: `fs:${DESK}`, data: { path: DESK, paths: [DESK], names: ['notes.txt'] } });
    await vi.advanceTimersByTimeAsync(1500);
    expect(names(DESK)).toEqual([]);
    w.close();
    await vi.advanceTimersByTimeAsync(800);
    expect(names(DESK)).toEqual(['notes.txt']);
  });
});
