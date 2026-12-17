import { createPinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type App, createApp, nextTick } from 'vue';
import { prefs } from '@/core/prefs';
import { FakeBroadcastChannel } from '@/testing/broadcast';
import type { FromLook, ToLook } from './bridge';

const call = vi.fn((..._: unknown[]) => Promise.resolve({ body: null }));
vi.mock('@/api/client', async (real) => ({ ...(await real<object>()), call: (...a: unknown[]) => call(...a) }));
const drag = vi.fn();
const sent: string[] = [];
let allows: (edge: string) => boolean = () => true;
vi.mock('@/shell/frame', () => ({ frame: { drag: () => drag(), send: (m: string) => sent.push(m) }, resizeFromEdges: (a: typeof allows) => { allows = a; return () => {}; } }));

vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);
const { default: QuickLookWindow } = await import('./QuickLookWindow.vue');

const observers: (() => void)[] = [];
const settle = () => new Promise((r) => setTimeout(r, 0));
const frame = () => document.querySelector<HTMLElement>('.ql');
const press = async (which: string) => { frame()!.querySelector<HTMLElement>(`.ql-head .ql-${which}`)!.click(); await settle(); await nextTick(); };
const key = async (k: string) => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); await settle(); };
const shapes = () => call.mock.calls.filter(([path]) => path === '/window/quicklook/shape').map(([, init]) => JSON.parse((init as RequestInit).body as string));
const pointer = (target: EventTarget, type: string, x: number, y: number) =>
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }));

let app: App;
let main: FakeBroadcastChannel;
let heard: FromLook[];
const tell = async (m: ToLook) => { main.postMessage(m); await settle(); await nextTick(); await nextTick(); };
const show = (name: string, more: object = {}) => tell({ type: 'show', file: { name, size: 1, time: 0 }, folder: '/Fotos', i: 1, n: 4, info: false, ...more });

const wheel = async (up: boolean, ctrlKey = true) => {
  frame()!.querySelector('.ql-body')!.dispatchEvent(new WheelEvent('wheel', { deltaY: up ? -100 : 100, ctrlKey, bubbles: true, cancelable: true }));
  await settle();
  await nextTick();
};
const zoom = () => Number(frame()!.style.getPropertyValue('--ql-zoom') || 1);

async function picture(w: number, h: number) {
  const img = frame()!.querySelector('img')!;
  Object.defineProperty(img, 'naturalWidth', { value: w, configurable: true });
  Object.defineProperty(img, 'naturalHeight', { value: h, configurable: true });
  img.dispatchEvent(new Event('load'));
  await nextTick();
}
// offsetHeight rounds to whole pixels, while the layout box keeps the fraction a player's height often has.
async function content(h: number, exact = h) {
  const c = frame()!.querySelector('.cv-compact')!;
  Object.defineProperty(c, 'offsetHeight', { value: h, configurable: true });
  c.getBoundingClientRect = () => ({ height: exact }) as DOMRect;
  for (const o of observers) o();
  await nextTick();
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', class {
    constructor(cb: () => void) { observers.push(cb); }
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  HTMLMediaElement.prototype.play = () => Promise.resolve();
  vi.stubGlobal('fetch', () => new Promise(() => {}));
});
beforeEach(async () => {
  FakeBroadcastChannel.open.clear();
  call.mockClear();
  drag.mockClear();
  sent.length = 0;
  prefs.quickTop = false;
  main = new FakeBroadcastChannel('cannoncommander-quicklook');
  heard = [];
  main.onmessage = (e) => heard.push(e.data as FromLook);
  app = createApp(QuickLookWindow).use(createPinia());
  app.mount(document.body.appendChild(document.createElement('div')));
  await settle();
});
afterEach(() => {
  app.unmount();
  document.body.innerHTML = '';
});

describe('the quick look in a window of its own', () => {
  it('asks the app\'s window what to show once it has loaded', () => {
    expect(heard).toEqual([{ type: 'hello' }]);
    expect(frame()).toBeNull();
  });

  it('shows the file it is told and tells the app the picture\'s shape', async () => {
    await show('strand.jpg');
    expect(frame()!.querySelector('.ql-name')!.textContent).toBe('strand.jpg');
    expect(frame()!.querySelector('img')!.getAttribute('src')).toContain('strand.jpg');
    await picture(1600, 900);
    expect(shapes()).toEqual([{ ratio: 1600 / 900, need: 0, width: 1600, height: 900 }]);
  });

  it('tells the app the height a text needs', async () => {
    await show('notizen.txt');
    await content(520);
    expect(shapes()).toEqual([{ ratio: 0, need: 520 }]);
  });

  it('tells the app the height in whole pixels, which is all a window has', async () => {
    await show('notizen.txt');
    frame()!.querySelector<HTMLElement>('.ql-body')!.style.padding = '14.4px';
    await content(520);
    expect(shapes()).toEqual([{ ratio: 0, need: 549 }]);
  });

  it('counts the fraction of a pixel in the height, so the content never scrolls by it', async () => {
    await show('notizen.txt');
    await content(562, 562.16);
    expect(shapes()).toEqual([{ ratio: 0, need: 563 }]);
  });

  it('tells the app what a song takes beside and below its cover', async () => {
    await show('lied.flac');
    frame()!.querySelector<HTMLElement>('.ql-body')!.style.padding = '14.4px';
    const c = frame()!.querySelector('.cv-compact')!, cover = frame()!.querySelector('.cv-cover')!;
    for (const el of [c, cover]) Object.defineProperty(el, 'offsetWidth', { value: 500, configurable: true });
    Object.defineProperty(cover, 'offsetHeight', { value: 500, configurable: true });
    await content(650);
    expect(shapes()).toEqual([{ ratio: 0, need: 679, beside: 28, below: 179 }]);
  });

  it("tells the app the shape of a document's page", async () => {
    await show('vertrag.pdf');
    const p = frame()!.querySelector<HTMLElement>('.cv-paper')!;
    p.style.aspectRatio = '600 / 849';
    Object.defineProperty(p, 'offsetWidth', { value: 600, configurable: true });
    Object.defineProperty(p, 'offsetHeight', { value: 849, configurable: true });
    await content(849);
    expect(shapes()).toEqual([{ ratio: 600 / 849, need: 0, width: 0, height: 0 }]);
  });

  it("keeps the page's shape while its box rounds to other whole pixels", async () => {
    await show('vertrag.pdf');
    const p = frame()!.querySelector<HTMLElement>('.cv-paper')!;
    p.style.aspectRatio = '600 / 849';
    for (const [w, h] of [[600, 849], [601, 849], [600, 850]]) {
      Object.defineProperty(p, 'offsetWidth', { value: w, configurable: true });
      Object.defineProperty(p, 'offsetHeight', { value: h, configurable: true });
      await content(h);
    }
    expect(shapes()).toEqual([{ ratio: 600 / 849, need: 0, width: 0, height: 0 }]);
  });

  it("tells the app a page's own size rather than the size it was drawn at", async () => {
    await show('vertrag.pdf');
    const p = frame()!.querySelector<HTMLElement>('.cv-paper')!;
    Object.assign(p.dataset, { w: '1587', h: '1123' });
    p.style.aspectRatio = '1587 / 1123';
    Object.defineProperty(p, 'offsetWidth', { value: 1587, configurable: true });
    Object.defineProperty(p, 'offsetHeight', { value: 1123, configurable: true });
    p.append(document.createElement('img'));
    await picture(1080, 764);
    await content(1123);
    expect(shapes().at(-1)).toEqual({ ratio: 1587 / 1123, need: 0, width: 1587, height: 1123 });
  });

  it('zooms a picture with Ctrl on the wheel and goes back to the whole picture on its button', async () => {
    await show('strand.jpg');
    await picture(1600, 900);
    expect(frame()!.querySelector('.ql-zoom')).toBeNull();
    await wheel(true);
    await wheel(true);
    expect(zoom()).toBeGreaterThan(1.2);
    await wheel(false);
    expect(zoom()).toBeGreaterThan(1);
    await press('zoom');
    expect(zoom()).toBe(1);
    expect(frame()!.querySelector('.ql-zoom')).toBeNull();
  });

  it('zooms no further out than the whole picture', async () => {
    await show('strand.jpg');
    await wheel(false);
    expect(zoom()).toBe(1);
  });

  it('leaves the plain wheel to scroll, for a picture as for a document', async () => {
    for (const name of ['strand.jpg', 'vertrag.pdf']) {
      await show(name);
      await wheel(true, false);
      expect(zoom()).toBe(1);
      await wheel(true);
      expect(zoom()).toBeGreaterThan(1);
    }
  });

  it('walks to the next and the previous file on the wheel where nothing is left to scroll', async () => {
    await show('strand.jpg');
    await wheel(false, false);
    expect(heard.at(-1)).toEqual({ type: 'key', key: 'ArrowDown' });
    await new Promise((r) => setTimeout(r, 250));
    await wheel(true, false);
    expect(heard.at(-1)).toEqual({ type: 'key', key: 'ArrowUp' });
  });

  it('scrolls a long file to its end before the wheel walks on', async () => {
    await show('vertrag.pdf');
    const b = frame()!.querySelector<HTMLElement>('.ql-body')!;
    Object.defineProperty(b, 'scrollHeight', { value: 2000, configurable: true });
    Object.defineProperty(b, 'clientHeight', { value: 500, configurable: true });
    await wheel(false, false);
    expect(heard.filter((m) => m.type === 'key')).toEqual([]);
  });

  it('keeps a pinned file on the wheel', async () => {
    await show('strand.jpg');
    await press('pin');
    await wheel(false, false);
    expect(heard.filter((m) => m.type === 'key')).toEqual([]);
  });

  it('shows the next file whole again', async () => {
    await show('strand.jpg');
    await wheel(true);
    await show('berg.jpg');
    expect(zoom()).toBe(1);
  });

  it('keeps the window as it is while a text is zoomed', async () => {
    await show('notizen.txt');
    await content(520);
    await wheel(true);
    await content(640);
    expect(shapes()).toEqual([{ ratio: 0, need: 520 }]);
  });

  it('moves a zoomed picture under the pointer instead of the window', async () => {
    await show('strand.jpg');
    await picture(1600, 900);
    await wheel(true);
    const img = frame()!.querySelector('img')!;
    pointer(img, 'pointerdown', 100, 100);
    pointer(window, 'pointermove', 160, 140);
    pointer(window, 'pointerup', 160, 140);
    expect(drag).not.toHaveBeenCalled();
  });

  it('tells a shape once while it stays and again for the next look', async () => {
    await show('strand.jpg');
    await picture(1600, 900);
    await show('berg.jpg');
    await picture(1600, 900);
    expect(shapes()).toHaveLength(1);
    await tell({ type: 'hide' });
    expect(frame()).toBeNull();
    await show('berg.jpg');
    await picture(1600, 900);
    expect(shapes()).toHaveLength(2);
  });

  it('lays the details over the file when the app says so', async () => {
    await show('strand.jpg', { info: true });
    expect(frame()!.classList).toContain('with-info');
  });

  it('hands its keys to the app\'s window, but leaves a field its own', async () => {
    await show('strand.jpg');
    const e = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    document.body.dispatchEvent(e);
    const field = document.body.appendChild(document.createElement('input'));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    await settle();
    expect(e.defaultPrevented).toBe(true);
    expect(heard.slice(1)).toEqual([{ type: 'key', key: ' ' }]);
  });

  it('closes from its close button', async () => {
    await show('strand.jpg');
    await press('close');
    expect(heard.at(-1)).toEqual({ type: 'close' });
  });

  it('goes back to its first size and place on a double click on its name bar', async () => {
    await show('notizen.txt');
    pointer(frame()!.querySelector('.ql-name')!, 'dblclick', 100, 10);
    await settle();
    expect(call.mock.calls.some(([path]) => path === '/window/quicklook/reset')).toBe(true);
  });

  it('moves the window when a picture is dragged, and leaves a click alone', async () => {
    await show('strand.jpg');
    const img = frame()!.querySelector('img')!;
    pointer(img, 'pointerdown', 100, 100);
    pointer(window, 'pointerup', 101, 100);
    expect(drag).not.toHaveBeenCalled();
    pointer(img, 'pointerdown', 100, 100);
    pointer(window, 'pointermove', 110, 100);
    pointer(window, 'pointermove', 130, 100);
    expect(drag).toHaveBeenCalledTimes(1);
  });

  it('lets a song be pulled only at its top and bottom, since its width follows its height', async () => {
    await show('strand.jpg');
    expect(allows('e')).toBe(true);
    await show('lied.flac');
    await content(520);
    expect(allows('n')).toBe(true);
    expect(allows('s')).toBe(true);
    expect(allows('e')).toBe(false);
    expect(allows('se')).toBe(false);
  });

  it('lets a text be pulled anywhere', async () => {
    await show('notizen.txt');
    await content(400);
    expect(allows('n')).toBe(true);
    expect(allows('se')).toBe(true);
  });

  it('keeps its file once pinned, while the app\'s window shows the next one elsewhere', async () => {
    await show('strand.jpg');
    await press('pin');
    expect(heard.at(-1)).toEqual({ type: 'pin' });
    await show('berg.jpg');
    await tell({ type: 'hide' });
    expect(frame()!.querySelector('.ql-name')!.textContent).toBe('strand.jpg');
    expect(frame()!.querySelector('.ql-pin')!.getAttribute('aria-pressed')).toBe('true');
  });

  it('follows the list again once unpinned', async () => {
    await show('strand.jpg');
    await press('pin');
    await press('pin');
    expect(sent.at(-1)).toBe('quicklook:unpin');
    expect(frame()!.querySelector('.ql-pin')!.getAttribute('aria-pressed')).toBe('false');
    await show('berg.jpg');
    expect(frame()!.querySelector('.ql-name')!.textContent).toBe('berg.jpg');
    await key('Escape');
    expect(heard.at(-1)).toEqual({ type: 'key', key: 'Escape' });
  });

  it('stops telling the app a shape once pinned, since the next look has a window of its own', async () => {
    await show('strand.jpg');
    await press('pin');
    await picture(1600, 900);
    expect(shapes()).toEqual([]);
  });

  it('closes a pinned window by itself, from its button, Escape or Space', async () => {
    await show('strand.jpg');
    await press('pin');
    await press('close');
    await key('Escape');
    await key(' ');
    expect(sent.filter((m) => m === 'quicklook:close')).toHaveLength(3);
    expect(heard.filter((m) => m.type === 'close' || m.type === 'key')).toEqual([]);
  });

  it('stays on top while the setting says so, and asks the app\'s window to change the setting', async () => {
    prefs.quickTop = true;
    await show('strand.jpg');
    expect(sent.at(-1)).toBe('quicklook:top:on');
    expect(frame()!.querySelector('.ql-top')!.getAttribute('aria-pressed')).toBe('true');
    await press('top');
    expect(heard.at(-1)).toEqual({ type: 'top' });
    prefs.quickTop = false;
    await nextTick();
    expect(sent.at(-1)).toBe('quicklook:top:off');
  });

  it('puts a pinned window on top by itself and leaves the setting for the next look alone', async () => {
    await show('strand.jpg');
    await press('pin');
    await press('top');
    expect(sent.at(-1)).toBe('quicklook:top:on');
    expect(heard.some((m) => m.type === 'top')).toBe(false);
    prefs.quickTop = true;
    await nextTick();
    prefs.quickTop = false;
    await nextTick();
    expect(sent.at(-1)).toBe('quicklook:top:on');
  });
});
