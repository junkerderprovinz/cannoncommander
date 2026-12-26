import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import { action, actions } from '@/core/actions';
import { addMessages, setLanguage } from '@/i18n';
import de from '../de.json';
import en from '../en.json';
import type { FileNode } from '../kinds';
import Video from './Video.vue';

const apps: ReturnType<typeof createApp>[] = [];
const n: FileNode = { name: 'Alt (1999).avi', size: 1000, time: 0 };
const path = '/mnt/user/filme/Alt (1999).avi';

function answer(plan: object) {
  const fetch = vi.fn(async (_url: string) => new Response(JSON.stringify(plan), { headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

async function mount(props: Record<string, unknown> = {}) {
  const view = ref<{ keys: (e: KeyboardEvent, combo: string) => unknown } | null>(null);
  const app = createApp({ render: () => h(Video, { ref: view, n, folder: '/mnt/user/filme', sibs: [n], ...props }) });
  app.use(createPinia());
  app.mount(document.body.appendChild(document.createElement('div')));
  apps.push(app);
  await vi.waitFor(() => expect(document.querySelector('video, .glim-empty, [class*="empty"]')).not.toBeNull());
  await nextTick();
  return view;
}

const video = () => document.querySelector('video')!;
const src = () => new URL(video().getAttribute('src')!, 'http://cc');
const shown = (sel: string) => document.querySelector(sel)!.textContent;

beforeAll(() => {
  addMessages('viewer', { de, en });
  setLanguage('en');
});
beforeEach(() => {
  setActivePinia(createPinia());
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});
afterEach(() => {
  apps.splice(0).forEach((a) => a.unmount());
  document.body.innerHTML = '';
  delete actions.launch;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the video', () => {
  it('plays a file the browser knows as it is', async () => {
    const fetch = answer({ play: 'direct', duration: 60 });
    await mount();
    expect(String(fetch.mock.calls[0]![0])).toContain('/fs/video?path=');
    expect(src().pathname).toBe('/api/v1/fs/raw');
    expect(src().searchParams.get('path')).toBe(path);
  });

  it('asks the server to stream what the browser cannot play, with the length the server measured', async () => {
    answer({ play: 'transcode', duration: 600 });
    await mount();
    expect(src().pathname).toBe('/api/v1/fs/video/stream');
    expect(src().searchParams.get('path')).toBe(path);
    expect(src().searchParams.has('t')).toBe(false);
    expect(video().getAttribute('preload')).toBe('none');
    expect(shown('.cv-ctrl .muted')).toBe('10:00');
  });

  it('starts the stream anew where a jump lands and counts on from there', async () => {
    answer({ play: 'remux', duration: 600 });
    const view = await mount();
    view.value!.keys(new KeyboardEvent('keydown'), 'ArrowRight');
    await nextTick();
    expect(src().searchParams.get('t')).toBe('10');
    Object.defineProperty(video(), 'currentTime', { value: 5, configurable: true });
    video().dispatchEvent(new Event('timeupdate'));
    await nextTick();
    expect(shown('.cv-now')).toBe('0:15');
  });

  it('moves the stream only once the scrub bar is let go', async () => {
    answer({ play: 'transcode', duration: 600 });
    await mount();
    const bar = document.querySelector<HTMLElement>('.cv-ctrl .cv-scrub')!;
    bar.getBoundingClientRect = () => ({ left: 0, width: 100 }) as DOMRect;
    bar.setPointerCapture = () => {};
    bar.dispatchEvent(Object.assign(new MouseEvent('pointerdown', { clientX: 50 }), { pointerId: 1 }));
    bar.onpointermove!(Object.assign(new MouseEvent('pointermove', { clientX: 25 }), { pointerId: 1 }) as PointerEvent);
    await nextTick();
    expect(shown('.cv-now')).toBe('2:30');
    expect(src().searchParams.has('t')).toBe(false);
    bar.onpointerup!(Object.assign(new MouseEvent('pointerup', { clientX: 25 }), { pointerId: 1 }) as PointerEvent);
    await nextTick();
    expect(src().searchParams.get('t')).toBe('150');
  });

  it('lets the scrub bar take the focus from the keyboard but not from a click', async () => {
    answer({ play: 'direct' });
    await mount();
    const bar = document.querySelector<HTMLElement>('.cv-ctrl .cv-scrub')!;
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    bar.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    expect(bar.tabIndex).toBe(0);
  });

  it('plays the file as it is when the server cannot say', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
    await mount();
    expect(src().pathname).toBe('/api/v1/fs/raw');
  });
});

describe('a video that does not play here', () => {
  it('says so in the preview when the server has no way to encode it', async () => {
    answer({ play: 'none', duration: 60 });
    await mount();
    expect(document.querySelector('video')).toBeNull();
    expect(document.body.textContent).toContain(en.media.noPlay);
  });

  it('says so in the preview when the browser gives up on the file', async () => {
    answer({ play: 'direct' });
    await mount();
    video().dispatchEvent(new Event('error'));
    await nextTick();
    expect(document.body.textContent).toContain(en.media.noPlay);
  });

  it('opens the file in its program in the desktop app', async () => {
    const launch = vi.fn();
    action('launch', { label: 'Open', run: launch });
    answer({ play: 'none' });
    await mount();
    document.querySelector<HTMLElement>('[data-run="launch"]')!.click();
    expect(launch).toHaveBeenCalledWith(path);
  });

  it('leaves it to the button what can still be done with the file', async () => {
    answer({ play: 'none' });
    await mount();
    expect(document.querySelector('.glim-empty-hint')).toBeNull();
  });

  it('offers the file for download in the browser', async () => {
    answer({ play: 'none' });
    await mount();
    const link = document.querySelector<HTMLAnchorElement>('a[download]')!;
    const url = new URL(link.href, 'http://cc');
    expect(url.pathname).toBe('/api/v1/fs/raw');
    expect(url.searchParams.get('download')).toBe('true');
  });
});
