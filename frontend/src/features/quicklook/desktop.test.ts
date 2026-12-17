import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type EffectScope, effectScope, nextTick, reactive } from 'vue';
import { prefs } from '@/core/prefs';
import { FakeBroadcastChannel } from '@/testing/broadcast';
import type { FromLook, ToLook } from './bridge';
import { look } from './state';

const tab = reactive({ path: '/Fotos', cursor: 0 });
const entries = [
  { name: 'strand.jpg', size: 1, time: 0 },
  { name: 'berg.jpg', size: 1, time: 0 },
];
const panels = { active: 0, T: () => tab, entries: () => entries, cursorEntry: () => entries[tab.cursor], open: vi.fn() };
vi.mock('@/stores/panels', () => ({ usePanels: () => panels }));

const call = vi.fn((..._: unknown[]) => Promise.resolve({ body: null }));
vi.mock('@/api/client', () => ({ call: (...a: unknown[]) => call(...a), json: (method: string, body: unknown) => ({ method, body: JSON.stringify(body) }) }));
const handlers: Record<string, () => void> = {};
vi.mock('@/api/sse', () => ({ on: (type: string, fn: () => void) => { handlers[type] = fn; } }));

vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);
const desktop = await import('./desktop');

// Each test follows anew, so the last one's watchers stop with it.
let scope: EffectScope;
const followInWindow = () => scope.run(desktop.followInWindow);
const setup = () => scope.run(desktop.default)!;

const settle = () => new Promise((r) => setTimeout(r, 0));
const opened = () => call.mock.calls.filter(([path, init]) => path === '/window/quicklook' && init).map(([, init]) => JSON.parse((init as RequestInit).body as string).open);

let other: FakeBroadcastChannel;
let heard: ToLook[];
const say = async (m: FromLook) => { other.postMessage(m); await settle(); await nextTick(); await settle(); };

beforeEach(() => {
  scope = effectScope();
  FakeBroadcastChannel.open.clear();
  call.mockClear();
  tab.cursor = 0;
  prefs.quickInfo = false;
  look.open = false;
  look.windowed = false;
  other = new FakeBroadcastChannel('cannoncommander-quicklook');
  heard = [];
  other.onmessage = (e) => heard.push(e.data as ToLook);
});
afterEach(() => {
  scope.stop();
  look.open = false;
});

describe('the quick look in a window of its own', () => {
  it('makes the window at once, so the first look opens without waiting', async () => {
    followInWindow();
    expect(look.windowed).toBe(true);
    expect(opened()).toEqual([false]);
  });

  it('tells the window the file and opens it', async () => {
    followInWindow();
    look.open = true;
    await nextTick();
    await settle();
    expect(heard.at(-1)).toMatchObject({ type: 'show', file: { name: 'strand.jpg' }, folder: '/Fotos', i: 1, n: 2, info: false });
    expect(opened()).toEqual([false, true]);
  });

  it('follows the cursor while it is open', async () => {
    followInWindow();
    look.open = true;
    await nextTick();
    tab.cursor = 1;
    await nextTick();
    await settle();
    expect(heard.at(-1)).toMatchObject({ type: 'show', file: { name: 'berg.jpg' }, i: 2 });
    expect(opened()).toEqual([false, true]);
  });

  it('empties and hides the window when it closes', async () => {
    followInWindow();
    look.open = true;
    await nextTick();
    look.open = false;
    await nextTick();
    await settle();
    expect(heard.at(-1)).toEqual({ type: 'hide' });
    expect(opened()).toEqual([false, true, false]);
  });

  it('tells a window that has just loaded what to show', async () => {
    followInWindow();
    look.open = true;
    await nextTick();
    await settle();
    heard = [];
    await say({ type: 'hello' });
    expect(heard).toMatchObject([{ type: 'show', file: { name: 'strand.jpg' } }]);
  });

  it('takes the keys pressed in the window as its own', async () => {
    followInWindow();
    look.open = true;
    await say({ type: 'key', key: 'ArrowDown' });
    expect(tab.cursor).toBe(1);
    await say({ type: 'key', key: 'i' });
    expect(prefs.quickInfo).toBe(true);
    await settle();
    expect(heard.at(-1)).toMatchObject({ info: true });
    await say({ type: 'key', key: ' ' });
    expect(look.open).toBe(false);
  });

  it('closes from the window\'s close button', async () => {
    followInWindow();
    look.open = true;
    await say({ type: 'close' });
    expect(look.open).toBe(false);
  });

  it('closes when the desktop app hides the window, as when the app goes to the tray', async () => {
    followInWindow();
    look.open = true;
    handlers['desktop.quicklookClosed']!();
    expect(look.open).toBe(false);
  });
});

describe('where the quick look opens', () => {
  it('opens in a window where the desktop app offers one', async () => {
    call.mockImplementationOnce(() => Promise.resolve({ body: null }));
    await setup();
    expect(look.windowed).toBe(true);
  });

  it('stays in the page where the app has no window for it, as on macOS', async () => {
    call.mockImplementationOnce(() => Promise.reject(new Error('desktopOnly')));
    await setup();
    expect(look.windowed).toBe(false);
  });

  it('lets a pinned window go and opens the next look in a new one', async () => {
    followInWindow();
    look.open = true;
    await settle();
    await say({ type: 'pin' });
    expect(call.mock.calls.some(([path, init]) => path === '/window/quicklook/pin' && (init as RequestInit).method === 'POST')).toBe(true);
    expect(look.open).toBe(false);
    expect(heard.at(-1)).toEqual({ type: 'hide' });
  });

  it('opens the look again on the file at the cursor once a window is unpinned', async () => {
    followInWindow();
    tab.cursor = 1;
    handlers['desktop.quicklookUnpinned']();
    await settle();
    expect(look.open).toBe(true);
    expect(heard.at(-1)).toMatchObject({ type: 'show', file: { name: 'berg.jpg' } });
  });

  it('keeps the next looks on top as the window asks', async () => {
    followInWindow();
    prefs.quickTop = false;
    await say({ type: 'top' });
    expect(prefs.quickTop).toBe(true);
    await say({ type: 'top' });
    expect(prefs.quickTop).toBe(false);
  });
});
