import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { type Job, ops } from '@/api/ops';
import { prefs } from '@/core/prefs';
import WindowHost from '@/core/WindowHost.vue';
import { win, winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import { useJobs } from '@/stores/jobs';
import { usePanels } from '@/stores/panels';
import de from './de.json';
import en from './en.json';
import { followJob, footFollows, inWindow, jobWindow, toggleDetails } from './follow';

beforeAll(() => addMessages('jobs', { de, en }));

const job = (over: Partial<Job> = {}): Job => ({
  id: 'j1', kind: 'copy', owner: 'jdp', state: 'running', position: 0, name: 'Urlaub', count: 1, dest: '/mnt/user/backups', totalBytes: 100, doneBytes: 40,
  totalFiles: 4, doneFiles: 1, rate: 10, left: 6, cap: 0, waitForParity: false, failedItems: 0, createdAt: '2026-11-20T09:30:00Z', ...over,
});
const top = () => winStack.at(-1)!;
const buttons = () => top().foot.filter((f) => f.label).map((f) => f.label);
function press(label: string) {
  const w = top(), f = w.foot.find((b) => b.label === label)!;
  if (!f.run || f.run(w.el!) !== false) w.close();
}
function started(over: Partial<Job> = {}) {
  const J = useJobs(), j = job(over);
  J.upsert(j);
  const w = win({ title: 'Kopieren', body: 'confirm', foot: [] });
  followJob(w, j);
  return { J, w, j };
}

beforeEach(() => {
  setActivePinia(createPinia());
  winStack.splice(0);
  vi.restoreAllMocks();
  prefs.keepJobWindow = false;
  prefs.jobDetails = false;
});

describe('a window that started a job', () => {
  it('stays and shows the job running, with the background, a cancel and the pause ahead, and the details switch at the start', () => {
    const { w } = started();
    expect(winStack).toEqual([w]);
    expect(w.props).toMatchObject({ id: 'j1' });
    expect(buttons()).toEqual(['Im Hintergrund', 'Abbrechen', 'Anhalten']);
    expect(top().foot.find((f) => f.primary)?.label).toBe('Anhalten');
    expect(w.startBody).toBeTruthy();
  });

  it('offers to go on while the job is paused', () => {
    const { J } = started();
    J.upsert(job({ state: 'paused' }));
    expect(buttons()).toEqual(['Im Hintergrund', 'Abbrechen', 'Weiter']);
  });

  it('closes by itself once the job is done and the box is unticked', () => {
    const { J } = started();
    J.upsert(job({ state: 'done', doneBytes: 100 }));
    expect(winStack).toHaveLength(0);
  });

  it('stays open with the result and the way to the target once the job is done and the box is ticked', () => {
    prefs.keepJobWindow = true;
    const { J } = started();
    J.upsert(job({ state: 'done', doneBytes: 100 }));
    expect(winStack).toHaveLength(1);
    expect(buttons()).toEqual(['Ziel öffnen', 'Schließen']);
    const go = vi.spyOn(usePanels(), 'go').mockResolvedValue(true);
    press('Ziel öffnen');
    expect(go).toHaveBeenCalledWith('/mnt/user/backups');
    expect(winStack).toHaveLength(0);
  });

  it('has nothing to open after a delete', () => {
    prefs.keepJobWindow = true;
    const { J } = started({ kind: 'trash', dest: undefined });
    J.upsert(job({ kind: 'trash', dest: undefined, state: 'done' }));
    expect(buttons()).toEqual(['Schließen']);
  });

  it('stays open after an error, whatever the box says, and can try again', async () => {
    const { J } = started();
    J.upsert(job({ state: 'failed', error: 'kein Platz' }));
    expect(winStack).toHaveLength(1);
    expect(buttons()).toEqual(['Schließen', 'Wiederholen']);
    expect(top().foot.find((f) => f.primary)?.label).toBe('Wiederholen');
    vi.spyOn(ops, 'jobStep').mockResolvedValue(job({ state: 'running' }));
    press('Wiederholen');
    await vi.waitFor(() => expect(buttons()).toEqual(['Im Hintergrund', 'Abbrechen', 'Anhalten']));
  });

  it('can take up a cancelled job again', () => {
    const { J } = started();
    J.upsert(job({ state: 'cancelled' }));
    expect(buttons()).toEqual(['Schließen', 'Wiederholen']);
  });

  it('goes to the background and leaves the job running', () => {
    const step = vi.spyOn(ops, 'jobStep');
    started();
    press('Im Hintergrund');
    expect(winStack).toHaveLength(0);
    expect(step).not.toHaveBeenCalled();
  });

  it('cancels the job from its foot and stays to show it end', () => {
    const step = vi.spyOn(ops, 'jobStep').mockResolvedValue(job({ state: 'cancelled' }));
    started();
    press('Abbrechen');
    expect(step).toHaveBeenCalledWith('j1', 'cancel');
    expect(winStack).toHaveLength(1);
  });

  it('pauses the job from its foot', () => {
    const step = vi.spyOn(ops, 'jobStep').mockResolvedValue(job({ state: 'paused' }));
    started();
    press('Anhalten');
    expect(step).toHaveBeenCalledWith('j1', 'pause');
    expect(winStack).toHaveLength(1);
  });

  it('remembers whether the window is opened up', () => {
    toggleDetails();
    expect(prefs.jobDetails).toBe(true);
    toggleDetails();
    expect(prefs.jobDetails).toBe(false);
  });
});

describe('a job started without a window', () => {
  it('gets a window of its own that shows it running', () => {
    const J = useJobs(), j = job();
    J.upsert(j);
    followJob(jobWindow('Kopieren'), j);
    expect(winStack).toHaveLength(1);
    expect(top()).toMatchObject({ title: 'Kopieren', props: { id: 'j1' } });
    expect(buttons()).toEqual(['Im Hintergrund', 'Abbrechen', 'Anhalten']);
    expect(inWindow(j)).toBe(true);
  });

  it('gets no window when it went through before it could be shown', () => {
    const J = useJobs(), j = job({ state: 'done', doneBytes: 100 });
    J.upsert(j);
    followJob(jobWindow('Kopieren'), j);
    expect(winStack).toHaveLength(0);
    expect(inWindow(j)).toBe(false);
  });

  it('is shown after all when it went through and the box is ticked', () => {
    prefs.keepJobWindow = true;
    const J = useJobs(), j = job({ state: 'done', doneBytes: 100 });
    J.upsert(j);
    followJob(jobWindow('Kopieren'), j);
    expect(buttons()).toEqual(['Ziel öffnen', 'Schließen']);
  });
});

describe('a job window', () => {
  it('closes the window that started a job which went through before it was taken up', () => {
    const { w } = started({ state: 'done', doneBytes: 100 });
    expect(winStack).not.toContain(w);
  });

  it('leaves the job alone when its window was closed while the job started', () => {
    const J = useJobs(), j = job();
    J.upsert(j);
    const w = win({ title: 'Kopieren', body: 'confirm', foot: [] });
    w.close();
    followJob(w, j);
    expect(winStack).toHaveLength(0);
    expect(inWindow(j)).toBe(false);
  });

  it('looks the same whichever window it grew out of', () => {
    const J = useJobs(), j = job({ kind: 'sync' });
    J.upsert(j);
    const w = win({ title: 'Synchronisieren', body: 'plan', wide: true, cls: 'bk bk-sync', foot: [] });
    followJob(w, j);
    expect(w).toMatchObject({ wide: false, cls: 'xwin' });
  });

  it('stays when a click lands beside it, so only the minimise sends it to the background', async () => {
    vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
    const app = createApp({ render: () => h(WindowHost) });
    app.mount(document.body.appendChild(document.createElement('div')));
    started();
    await nextTick();
    const backdrop = document.querySelector<HTMLElement>('.glim-modal-backdrop')!;
    backdrop.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await nextTick();
    expect(winStack).toHaveLength(1);
    app.unmount();
    vi.unstubAllGlobals();
  });
});

describe('a route window', () => {
  const route = { from: '<svg/>', to: '<svg/>', fromLabel: 'Fotos', toLabel: 'backups' };
  let app: ReturnType<typeof createApp> | undefined;
  async function shown(over: Partial<Job> = {}) {
    vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
    const J = useJobs(), j = job(over);
    J.upsert(j);
    const w = win({ title: 'Kopieren', house: 'route', body: 'ask', props: { route }, foot: [] });
    followJob(w, j);
    app = createApp({ render: () => h(WindowHost) });
    app.mount(document.body.appendChild(document.createElement('div')));
    await nextTick();
    return { J, w, text: (sel: string) => document.querySelector(sel)?.textContent?.trim() };
  }
  afterEach(() => {
    app?.unmount();
    app = undefined;
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('keeps its way and fills it as the job runs', async () => {
    const { w, text } = await shown();
    expect(w).toMatchObject({ house: 'route', props: { id: 'j1', route } });
    expect(inWindow(job())).toBe(true);
    expect(text('.house-head')).toBe('Wird kopiert');
    expect(document.querySelector('.house-fill')!.getAttribute('style')).toContain('--pct: 40%');
    expect(text('.house-facts')).toContain('40 %');
  });

  it('lets the source fade while a move takes it away', async () => {
    await shown({ kind: 'move' });
    expect(document.querySelector('.house-tile--leaving')).not.toBeNull();
  });

  it('says it stopped where it broke, with the reason', async () => {
    const { J, text } = await shown();
    J.upsert(job({ state: 'failed', error: 'disk3 antwortet nicht mehr' }));
    await nextTick();
    expect(text('.house-head')).toBe('Kopieren abgebrochen');
    expect(text('.house-sub')).toBe('disk3 antwortet nicht mehr');
    expect(document.querySelector('.house-break')).not.toBeNull();
  });

  it('lands a seal on the goal once it is through and the window stays', async () => {
    prefs.keepJobWindow = true;
    const { J, text } = await shown();
    J.upsert(job({ state: 'done', doneBytes: 100, startedAt: '2026-11-20T09:30:00Z', finishedAt: '2026-11-20T09:30:48Z' }));
    await nextTick();
    expect(text('.house-head')).toBe('Urlaub kopiert');
    expect(text('.house-sub')).toBe('100 B in 48 s');
    expect(document.querySelector('.house-end:last-child [data-part="seal"]')).not.toBeNull();
  });
});

describe('a window that shows a job of its own', () => {
  function own(over: Partial<Job> = {}, how: Parameters<typeof footFollows>[2] = {}) {
    const J = useJobs();
    J.upsert(job(over));
    const w = win({ title: 'Archiv testen', body: 'rows', foot: [] });
    footFollows(w, () => J.find('j1'), how);
    return { J, w };
  }

  it('keeps its body and follows the job in its foot', () => {
    const { J, w } = own();
    expect(w.body).toBe('rows');
    expect(buttons()).toEqual(['Im Hintergrund', 'Abbrechen', 'Anhalten']);
    J.upsert(job({ state: 'paused' }));
    expect(buttons()).toEqual(['Im Hintergrund', 'Abbrechen', 'Weiter']);
  });

  it('stays open once the job is done and shows what the window offers then', () => {
    const { J } = own({}, { done: () => [{ label: 'Speichern', primary: true }] });
    J.upsert(job({ state: 'done' }));
    expect(winStack).toHaveLength(1);
    expect(buttons()).toEqual(['Speichern']);
  });

  it('leaves out the background for a job that ends with its window', () => {
    own({}, { background: false });
    expect(buttons()).toEqual(['Abbrechen', 'Anhalten']);
  });

  it('starts the job afresh through the window after a failure', () => {
    const again = vi.fn();
    const { J } = own({}, { retry: again });
    J.upsert(job({ state: 'failed' }));
    expect(buttons()).toEqual(['Schließen', 'Wiederholen']);
    press('Wiederholen');
    expect(again).toHaveBeenCalled();
    expect(winStack).toHaveLength(1);
  });
});
