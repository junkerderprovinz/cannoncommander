// Reordering by dragging in the jobs list: the carried job follows the pointer, the others make room while it passes,
// and the new order is written once, on the drop.
import { createPinia, setActivePinia } from 'pinia';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import type { Job } from '@/api/ops';
import JobsBody from '@/features/jobs/JobsBody.vue';
import { useJobs } from '@/stores/jobs';

// jsdom lays nothing out, so every item of a list is 40px tall and stands 10px below the one before it.
const ROW = 40;
const STEP = 50;
const listed = (el: HTMLElement) => !!el.parentElement?.matches('.job-list');
const slot = (el: HTMLElement) => [...el.parentElement!.children].indexOf(el);
const layout: Record<string, (el: HTMLElement) => number> = {
  offsetTop: (el) => (listed(el) ? slot(el) * STEP : 0),
  offsetHeight: (el) => (listed(el) ? ROW : 0),
  offsetLeft: () => 0,
  offsetWidth: (el) => (listed(el) ? 200 : 0),
};
const native = Object.fromEntries(Object.keys(layout).map((k) => [k, Object.getOwnPropertyDescriptor(HTMLElement.prototype, k)!]));

function point(target: EventTarget, type: string, y: number, pointerType = 'mouse') {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 10, clientY: y, button: 0 });
  Object.defineProperties(e, { pointerId: { value: 1 }, pointerType: { value: pointerType } });
  target.dispatchEvent(e);
}

let unmount = () => {};
async function mount(component: Parameters<typeof createApp>[0]) {
  const el = document.createElement('div');
  document.body.append(el);
  const app = createApp(component);
  app.mount(el);
  unmount = () => app.unmount();
  await nextTick();
}

const jobOrder = () => [...document.querySelectorAll<HTMLElement>('.job-list [data-job]')].map((el) => el.dataset.job);
const job = (id: string) => document.querySelector<HTMLElement>(`[data-job="${id}"]`)!;

beforeAll(() => {
  for (const [k, get] of Object.entries(layout)) Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get() { return get(this); } });
  setActivePinia(createPinia());
  const jobs = useJobs();
  for (const [i, id] of ['a', 'b', 'c'].entries()) jobs.upsert({ id, kind: 'copy', state: 'queued', position: i, createdAt: '2026-11-07T10:00:00Z' } as Job);
});
afterAll(() => {
  for (const [k, d] of Object.entries(native)) Object.defineProperty(HTMLElement.prototype, k, d);
});
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  unmount();
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a carried job', () => {
  it('sets the other jobs lifting gently, as full-width rows do, until it is let go', async () => {
    await mount(JobsBody);
    const list = document.querySelector('.job-list')!;
    expect(list.querySelectorAll(':scope > .job')).toHaveLength(3);
    point(job('b'), 'pointerdown', 70);
    point(document, 'pointermove', 76);
    await nextTick();
    expect(list.classList).toContain('glim-drag-armed');
    expect(list.classList).toContain('glim-drag-rows');
    expect([...list.querySelectorAll<HTMLElement>('.glim-drag-lift')].map((el) => el.dataset.job)).toEqual(['b']);
    point(document, 'pointerup', 76);
    await nextTick();
    expect(list.classList).not.toContain('glim-drag-armed');
  });

  it('moves the others aside while it passes and tells the server once, on the drop', async () => {
    const jobs = useJobs();
    const move = vi.spyOn(jobs, 'move').mockResolvedValue();
    await mount(JobsBody);
    point(job('a'), 'pointerdown', 20);
    point(document, 'pointermove', 51);
    await nextTick();
    expect(jobOrder()).toEqual(['b', 'a', 'c']);
    expect(move).not.toHaveBeenCalled();
    point(document, 'pointerup', 51);
    await nextTick();
    expect(move).toHaveBeenCalledTimes(1);
    expect(move.mock.calls[0]![0].id).toBe('a');
    expect(move.mock.calls[0]![1]).toBe(1);
  });

  it('leaves a press on one of its buttons to the button', async () => {
    await mount(JobsBody);
    point(job('a').querySelector('[data-jact="cancel"]')!, 'pointerdown', 20);
    point(document, 'pointermove', 60);
    await nextTick();
    expect(document.querySelector('.glim-drag-lift')).toBeNull();
  });
});
