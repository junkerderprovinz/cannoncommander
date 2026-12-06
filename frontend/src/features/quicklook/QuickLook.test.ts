import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, reactive } from 'vue';
import { prefs } from '@/core/prefs';
import { closeWin, win } from '@/core/windows';
import setup from './index';
import { look } from './state';

const tab = reactive({ path: '/Fotos', cursor: 0 });
const entries = [
  { name: 'strand.jpg', size: 1, time: 0 },
  { name: 'berg.jpg', size: 1, time: 0 },
  { name: 'turm.jpg', size: 1, time: 0 },
  { name: 'lied.flac', size: 1, time: 0 },
];
const panels = { active: 0, T: () => tab, entries: () => entries, cursorEntry: () => entries[tab.cursor], open: vi.fn() };
vi.mock('@/stores/panels', () => ({ usePanels: () => panels }));

const frame = () => document.querySelector<HTMLElement>('.ql')!;
const size = () => [parseFloat(frame().style.width), parseFloat(frame().style.height)];
const place = () => [parseFloat(frame().style.left), parseFloat(frame().style.top)];
const pointer = (target: EventTarget, type: string, x: number, y: number) =>
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }));
const key = (target: EventTarget, k: string) => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
  target.dispatchEvent(e);
  return e;
};

async function picture(w: number, h: number) {
  const img = frame().querySelector('img')!;
  Object.defineProperty(img, 'naturalWidth', { value: w, configurable: true });
  Object.defineProperty(img, 'naturalHeight', { value: h, configurable: true });
  img.dispatchEvent(new Event('load'));
  await nextTick();
}

// The window learns its content's height from a ResizeObserver, which the test calls by hand.
const observers: (() => void)[] = [];
async function content(h: number) {
  Object.defineProperty(frame().querySelector('.cv-compact')!, 'offsetHeight', { value: h, configurable: true });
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
  // jsdom plays nothing, and a song starts by itself in the quick look.
  HTMLMediaElement.prototype.play = () => Promise.resolve();
  setActivePinia(createPinia());
  setup();
});
beforeEach(async () => {
  prefs.quickBox = { x: 200, y: 150, w: 400, h: 300 };
  tab.cursor = 0;
  look.open = true;
  await nextTick();
});
afterEach(async () => {
  look.open = false;
  await nextTick();
});

describe('the quick look', () => {
  it('lays nothing over the list and stays open while the list is clicked', async () => {
    pointer(document.body, 'pointerdown', 5, 5);
    pointer(document.body, 'mousedown', 5, 5);
    await nextTick();
    expect(look.open).toBe(true);
    expect(document.querySelector('.ql-scrim')).toBeNull();
    expect(frame().getAttribute('aria-modal')).toBeNull();
  });

  it('shows the file the cursor moves to', async () => {
    tab.cursor = 1;
    await nextTick();
    expect(frame().querySelector('.ql-name')!.textContent).toBe('berg.jpg');
    expect(frame().querySelector('img')!.getAttribute('src')).toContain('berg.jpg');
  });

  it('takes the shape of the picture it shows', async () => {
    await picture(1600, 900);
    const [w, h] = size();
    expect(w / h).toBeCloseTo(16 / 9);
    await picture(600, 900);
    const [w2, h2] = size();
    expect(w2 / h2).toBeCloseTo(2 / 3);
  });

  it('moves where it is dragged and keeps the place for next time', async () => {
    await picture(1600, 900);
    const [x, y] = place();
    expect(Number.isFinite(x! + y!)).toBe(true);
    pointer(frame().querySelector('img')!, 'pointerdown', 500, 300);
    pointer(window, 'pointermove', 460, 340);
    pointer(window, 'pointerup', 460, 340);
    await nextTick();
    expect(place()).toEqual([x - 40, y + 40]);
    look.open = false;
    await nextTick();
    look.open = true;
    await nextTick();
    await picture(1600, 900);
    expect(place()).toEqual([x - 40, y + 40]);
  });

  it('grows from a corner and keeps the picture\'s shape', async () => {
    await picture(1600, 900);
    const [w] = size();
    const corner = frame().querySelector('[data-edge="nw"]')!;
    pointer(corner, 'pointerdown', 100, 100);
    pointer(window, 'pointermove', 60, 100);
    pointer(window, 'pointerup', 60, 100);
    await nextTick();
    const [w2, h2] = size();
    expect(w2).toBeCloseTo(w + 40);
    expect(w2 / h2).toBeCloseTo(16 / 9);
  });

  it('takes the height a song needs instead of scrolling', async () => {
    tab.cursor = 3;
    await nextTick();
    await content(520);
    expect(size()).toEqual([400, 520]);
    expect(place()[1]).toBe(40);
  });

  it('scrolls a song only once it is taller than the screen', async () => {
    tab.cursor = 3;
    await nextTick();
    await content(5000);
    expect(size()[1]).toBe(innerHeight);
    expect(place()[1]).toBe(0);
  });

  it('leaves the page empty where the desktop app shows it in a window of its own', async () => {
    look.windowed = true;
    await nextTick();
    expect(document.querySelector('.ql')).toBeNull();
    look.windowed = false;
  });

  it('closes with its close button', async () => {
    const close = frame().querySelector<HTMLElement>('.ql-head button')!;
    pointer(close, 'pointerdown', 0, 0);
    close.click();
    await nextTick();
    expect(look.open).toBe(false);
  });
});

describe('the quick look keys', () => {
  it('walk through the folder with the arrows', async () => {
    key(document.body, 'ArrowDown');
    await nextTick();
    expect(frame().querySelector('.ql-name')!.textContent).toBe('berg.jpg');
  });

  it('leave typing in a field alone', () => {
    const field = document.body.appendChild(document.createElement('input'));
    const e = key(field, ' ');
    expect(e.defaultPrevented).toBe(false);
    expect(look.open).toBe(true);
    field.remove();
  });

  it('go to a window opened above it', () => {
    win({ title: 'Löschen', body: 'Wirklich?' });
    key(document.body, 'Escape');
    expect(look.open).toBe(true);
    closeWin();
  });
});
