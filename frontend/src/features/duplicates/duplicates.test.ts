import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type App, createApp, h, nextTick } from 'vue';
import { type Job, ops } from '@/api/ops';
import { tools } from '@/api/tools';
import { prefs } from '@/core/prefs';
import { toasts } from '@/core/toast';
import { win, winStack } from '@/core/windows';
import { loadFeatures } from '@/features';
import { setLanguage } from '@/i18n';
import { useJobs } from '@/stores/jobs';
import { useListing } from '@/stores/listing';
import DupsBody from './DupsBody.vue';

const HERE = '/mnt/user/Fotos';
const job = (kind: string, over: Partial<Job> = {}): Job => ({
  id: kind, kind, owner: 'jdp', state: 'done', position: 0, name: 'Fotos', count: 1, totalBytes: 0, doneBytes: 0,
  totalFiles: 1, doneFiles: 1, rate: 0, left: null, cap: 0, waitForParity: false, failedItems: 0, createdAt: '2026-11-20T09:30:00Z', ...over,
});
const copy = (at: string, mtime: string) => ({ path: `${at}/a.jpg`, at, mtime });
let app: App | undefined;

beforeAll(() => {
  setLanguage('de');
  setActivePinia(createPinia());
  loadFeatures();
});
beforeEach(() => {
  winStack.splice(0);
  toasts.splice(0);
  useListing().lists.set(HERE, { path: HERE, items: [] });
  vi.spyOn(useListing(), 'load').mockResolvedValue({ path: HERE, items: [] });
  vi.spyOn(tools, 'duplicates').mockResolvedValue(job('duplicates', {
    result: { files: 2, wasted: 1024, groups: [{ name: 'a.jpg', size: 1024, wasted: 1024, sha256: 'x', copies: [copy(HERE, '2026-11-02T09:00:00Z'), copy(`${HERE}/alt`, '2026-11-01T09:00:00Z')] }] },
  } as never));
});
afterEach(() => {
  app?.unmount();
  vi.restoreAllMocks();
  prefs.trash = true;
});

// Opens the window with the older copy picked.
async function picked() {
  win({ title: 'Doppelte Dateien', body: DupsBody });
  const w = winStack.at(-1)!;
  app = createApp({ render: () => h(DupsBody, { root: HERE, win: w, close: () => {} }) });
  const el = document.body.appendChild(document.createElement('div'));
  app.mount(el);
  await vi.waitFor(() => expect(el.querySelector('.bk-copy')).toBeTruthy());
  el.querySelector<HTMLElement>('[data-bk-keep="new"]')!.click();
  await nextTick();
  return { w, go: w.foot.find((f) => f.primary)! };
}

describe('removing duplicate copies', () => {
  it('puts them in the trash at once, where they can come back from', async () => {
    const started = vi.spyOn(useJobs(), 'start').mockResolvedValue(job('trash'));
    const { w, go } = await picked();
    expect(w.foot.find((f) => f.start)!.start).toBe('Gelöschte Kopien landen im Papierkorb');
    expect(go.sure).toBeUndefined();
    go.run!(w.el!);
    expect(started.mock.calls[0]![0]).toEqual({ kind: 'trash', params: { paths: [`${HERE}/alt/a.jpg`] } });
  });

  it('deletes them for good on a second click while the trash is switched off', async () => {
    prefs.trash = false;
    vi.spyOn(ops, 'job').mockResolvedValue(job('delete') as never);
    const started = vi.spyOn(useJobs(), 'start').mockResolvedValue(job('delete'));
    const { w, go } = await picked();
    expect(w.foot.find((f) => f.start)!.start).toBe('Gelöschtes ist sofort endgültig weg');
    expect(go.sure).toBe('Wirklich löschen?');
    go.run!(w.el!);
    expect(started.mock.calls[0]![0]).toEqual({ kind: 'delete', params: { paths: [`${HERE}/alt/a.jpg`] } });
    await vi.waitFor(() => expect(toasts.map((x) => x.text)).toEqual(['1 Kopie endgültig gelöscht, 1 KB frei']));
  });
});

describe('a folder without duplicates', () => {
  it('says how many files it looked through', async () => {
    vi.spyOn(tools, 'duplicates').mockResolvedValue(job('duplicates', { result: { files: 7, wasted: 0, groups: [] } } as never));
    win({ title: 'Doppelte Dateien', body: DupsBody });
    app = createApp({ render: () => h(DupsBody, { root: HERE, win: winStack.at(-1)!, close: () => {} }) });
    const el = document.body.appendChild(document.createElement('div'));
    app.mount(el);
    await vi.waitFor(() => expect(el.querySelector('.glim-empty')).toBeTruthy());
    expect(el.querySelector('.glim-empty .glim-empty-hint')?.textContent).toBe('7 Dateien durchsucht');
  });
});
