import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, shallowReactive } from 'vue';
import type { Job } from '@/api/ops';
import type { Share } from '@/api/tools';
import type { WinEntry } from '@/core/windows';
import jobsDe from '@/features/jobs/de.json';
import { loadMarks } from '@/features/config/remotes';
import { addMessages, setLanguage } from '@/i18n';
import { useJobs } from '@/stores/jobs';
import de from './de.json';
import en from './en.json';
import SentBody from './SentBody.vue';

beforeAll(async () => {
  addMessages('share', { de, en });
  addMessages('jobs', { de: jobsDe });
  await setLanguage('de');
  await loadMarks();
});

const link: Share = {
  id: 's1', slug: 's1', kind: 'folder', name: 'Urlaub 2026', message: '', paths: ['/mnt/user/Fotos/Urlaub 2026'], owner: 'anna', created: '2026-12-14T12:00:00Z',
  expires: '2026-12-21T12:00:00Z', password: true, limit: 20, downloads: 0, views: 0, uploads: false, uploadLimit: 0, uploaded: 0, notify: false,
  state: 'pending', target: { id: 'c1', kind: 'castleparcel', name: 'parcel.example.org' }, job: 'j1',
} as Share;
const running = {
  id: 'j1', kind: 'shareOut', owner: 'anna', state: 'running', position: 0, name: 'Urlaub 2026', count: 1, totalBytes: 1000, doneBytes: 400,
  totalFiles: 7, doneFiles: 3, rate: 0, left: null, cap: 0, waitForParity: false, failedItems: 0, createdAt: '2026-12-14T12:00:00Z',
} as Job;

let app: ReturnType<typeof createApp> | undefined;
let w: WinEntry;
beforeEach(() => {
  setActivePinia(createPinia());
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(running), { status: 200, headers: { 'Content-Type': 'application/json' } })));
});
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = '';
});

async function open() {
  w = shallowReactive({ foot: [] }) as unknown as WinEntry;
  app = createApp({ render: () => h(SentBody, { link, win: w }) });
  app.mount(document.body.appendChild(document.createElement('div')));
  for (let i = 0; i < 4; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await nextTick();
  }
}
const q = <E extends Element = HTMLElement>(sel: string) => document.querySelector<E>(sel);
const foot = () => w.foot.map((f) => f.label);
const end = async (change: Partial<Job>) => {
  useJobs().upsert({ ...running, ...change });
  await nextTick();
  await nextTick();
};

describe('the window of a link on another server', () => {
  it('shows the upload on its way from the files to the provider while the job runs', async () => {
    await open();
    expect(q('.house-head')?.textContent).toBe('Wird zu CastleParcel hochgeladen');
    expect([...document.querySelectorAll('.house-end figcaption')].map((f) => f.textContent)).toEqual(['Urlaub 2026', 'CastleParcel']);
    expect(q('.house-fill')?.getAttribute('style')).toContain('--pct: 40%');
    expect(foot()).toEqual(['Im Hintergrund', 'Anhalten', 'Abbrechen']);
  });

  it('turns into the link with its code once the files are there', async () => {
    await open();
    await end({ state: 'done', doneBytes: 1000, result: { share: 's1', link: 'https://parcel.example.org/p/abc#key' } });
    expect(q('.house-head')?.textContent).toBe('Der Link steht');
    expect(q<HTMLInputElement>('.house-link input')?.value).toBe('https://parcel.example.org/p/abc#key');
    expect(q('.house-qr svg')).not.toBeNull();
    expect(q('.house-sub')?.textContent).toContain('höchstens 20 Downloads, mit Passwort');
    expect(foot()).toEqual(['Link entfernen', 'Fertig']);
    expect(w.foot[0]!.sure).toBe('Wirklich entfernen?');
  });

  it('says in the provider\'s terms why it did not work and offers another try', async () => {
    await open();
    await end({ state: 'failed', errorCode: 'storageFull', error: 'the server has no room left' });
    expect(q('.house-head')?.textContent).toBe('Teilen über CastleParcel hat nicht geklappt');
    expect(q('.house-sub')?.textContent).toBe('Auf dem Server ist kein Platz mehr frei.');
    expect(q('.house-break')).not.toBeNull();
    expect(foot()[0]).toBe('Wiederholen');
  });
});
