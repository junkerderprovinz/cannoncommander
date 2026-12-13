import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { action, actions } from '@/core/actions';
import { host } from '@/core/host';
import { MENUS } from '@/core/menus';
import { firstVisit, mergeServerPrefs, PREFS_KEY, prefs } from '@/core/prefs';
import { winStack } from '@/core/windows';
import { addMessages, setLanguage } from '@/i18n';
import desktopDe from '@/features/desktop/de.json';
import desktopEn from '@/features/desktop/en.json';
import keysDe from '@/features/keys/de.json';
import keysEn from '@/features/keys/en.json';
import de from './de.json';
import en from './en.json';
import setup, { openWelcome } from '.';
import raw from '@/assets/brand/cannoncommander.svg?raw';
import { welcomeDue, welcomeLogo, welcomeOnLoad } from './welcome';
import WelcomeBody from './WelcomeBody.vue';

let app: ReturnType<typeof createApp> | undefined;
let closed = 0;
const settle = async () => { for (let i = 0; i < 3; i++) await nextTick(); };
const card = (way: string) => document.querySelector<HTMLButtonElement>(`[data-way="${way}"]`)!;
const checked = () => [...document.querySelectorAll('[role="radio"][aria-checked="true"]')].map((c) => c.getAttribute('data-way'));
const names = () => [...document.querySelectorAll('.wl-name')].map((n) => n.textContent);
const kept = () => JSON.parse(localStorage.getItem(PREFS_KEY)!);

async function show() {
  app = createApp({ render: () => h(WelcomeBody, { close: () => closed++ }) });
  app.mount(document.body.appendChild(document.createElement('div')));
  await settle();
}

beforeAll(() => {
  addMessages('welcome', { de, en });
  addMessages('desktop', { de: desktopDe, en: desktopEn });
  addMessages('keys', { de: keysDe, en: keysEn });
  setLanguage('de');
  action('sidePane', { label: 'Vorschaubereich', run: () => {} });
});
beforeEach(() => {
  closed = 0;
  Object.assign(prefs, { desktopStyle: '', dual: true, clickSelect: false, keys: null, welcomed: undefined });
});
afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = '';
  while (winStack.length) winStack.at(-1)!.close();
});

describe('in the desktop app', () => {
  beforeEach(() => { host.desktop = true; });

  it('offers one window or two, with two picked as it ships', async () => {
    await show();
    expect(names()).toEqual(['Ein Fenster', 'Zwei Fenster']);
    expect(checked()).toEqual(['dual']);
  });

  it('shows one panel the moment one window is picked, with the keys and clicks that go with it, and keeps it', async () => {
    await show();
    card('single').click();
    await settle();
    expect(prefs).toMatchObject({ desktopStyle: 'explorer', dual: false, clickSelect: true });
    expect((prefs.keys as { preset: string }).preset).toBe('explorer');
    expect(actions.sidePane!.key).toBe('Alt+P');
    expect(kept()).toMatchObject({ desktopStyle: 'explorer', dual: false });
    expect(checked()).toEqual(['single']);
  });

  it('brings both panels back with two windows', async () => {
    await show();
    card('single').click();
    card('dual').click();
    expect(prefs).toMatchObject({ desktopStyle: 'commander', dual: true, clickSelect: false, keys: null });
  });

  it('stays with two windows when the window is closed without a pick', () => {
    openWelcome();
    winStack.at(-1)!.close();
    expect(prefs).toMatchObject({ desktopStyle: 'commander', dual: true, welcomed: true });
  });
});

describe('in the browser', () => {
  beforeEach(() => { host.desktop = false; });

  it('offers one panel or two and leaves the keys as they are', async () => {
    await show();
    expect(names()).toEqual(['Ein Fenster', 'Zwei Fenster']);
    card('single').click();
    expect(prefs).toMatchObject({ dual: false, desktopStyle: '', clickSelect: false, keys: null });
    expect(kept().dual).toBe(false);
  });

  it('picks with the arrow keys and closes on Enter', async () => {
    await show();
    card('dual').focus();
    card('dual').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await settle();
    expect(checked()).toEqual(['single']);
    expect(prefs.dual).toBe(false);
    expect(document.activeElement).toBe(card('single'));
    expect(card('single').tabIndex).toBe(0);
    expect(card('dual').tabIndex).toBe(-1);
    card('single').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    card('dual').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(prefs.dual).toBe(true);
    expect(closed).toBe(1);
  });
});

describe('the cards', () => {
  it('describe only the layout, never how to work it', async () => {
    for (const desktop of [true, false]) {
      host.desktop = desktop;
      await show();
      const how = [...document.querySelectorAll('.wl-how')].map((n) => n.textContent!);
      expect(how).toHaveLength(2);
      for (const text of how) expect(text).not.toMatch(/F\d|Klick|Strg|Maus|Taste|Explorer|Commander/);
      app!.unmount();
      app = undefined;
    }
  });

  it('draw a little window at work: a folder opening in one, a file crossing over in two', async () => {
    await show();
    const single = card('single');
    const dual = card('dual');
    expect(single.querySelectorAll('.wl-sk-row')).toHaveLength(5);
    expect(single.querySelector('.wl-sk-crumb')).not.toBeNull();
    expect(single.querySelector('.wl-sk-chip')).toBeNull();
    expect(dual.querySelector('.wl-sk-chip')).not.toBeNull();
    expect(dual.querySelector('.wl-sk-new')).not.toBeNull();
    expect(dual.querySelectorAll('.wl-sketch-panel')).toHaveLength(3);
    // For reduced motion the highlight fades from row to row and the opened folder fades in, so nothing has to move.
    expect(single.querySelectorAll('.wl-sk-glow')).toHaveLength(3);
    expect(dual.querySelectorAll('.wl-sk-glow')).toHaveLength(3);
    expect(single.querySelectorAll('.wl-sk-alt')).toHaveLength(5);
    // A mouse pointer drives it all, with a ring for its clicks, and stands at four places for reduced motion.
    for (const c of [single, dual]) {
      expect(c.querySelectorAll('.wl-sk-ptr .wl-sk-arrow')).toHaveLength(1);
      expect(c.querySelectorAll('.wl-sk-ptr .wl-sk-ring')).toHaveLength(1);
      expect(c.querySelectorAll('.wl-sk-ptr-at .wl-sk-arrow')).toHaveLength(4);
    }
  });
});

describe('the sketches', () => {
  it('come together from their depths: the window at the back, the panels and rows, and the pointer nearest', async () => {
    await show();
    const layers = (way: string) => [...card(way).querySelectorAll('svg.wl-sketch [data-part]')].map((el) => `${el.getAttribute('data-part')} ${el.getAttribute('class')}`);
    expect(card('single').querySelector('svg.wl-sketch')!.classList.contains('glim-art-scene')).toBe(true);
    expect(layers('single')).toEqual(['frame glim-art-l1', 'bar glim-art-l2', 'side glim-art-l2', 'panels glim-art-l3', 'rows glim-art-l4', 'pointer glim-art-l6']);
    expect(layers('dual')).toEqual(['frame glim-art-l1', 'bar glim-art-l2', 'side glim-art-l2', 'panels glim-art-l3', 'rows glim-art-l4', 'file glim-art-l5', 'pointer glim-art-l6']);
    for (const way of ['single', 'dual']) expect(card(way).querySelectorAll('[data-part] [data-part]')).toHaveLength(0);
  });

  it('paint in the picture palette only', async () => {
    await show();
    expect(document.querySelectorAll('.wl-sketch [fill^="#"], .wl-sketch [stroke^="#"]')).toHaveLength(0);
  });
});

describe('the welcome window', () => {
  it('greets a first visit until it has been closed once', () => {
    expect(firstVisit()).toBe(true);
    expect(welcomeDue()).toBe(true);
    prefs.welcomed = true;
    expect(welcomeDue()).toBe(false);
  });

  it('greets every load of a preview that asks for it, even a browser that has been there before', () => {
    prefs.welcomed = true;
    expect(welcomeOnLoad()).toBe(false);
    vi.stubEnv('VITE_WELCOME_EVERY_LOAD', '1');
    try {
      expect(welcomeOnLoad()).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('leaves somebody alone whose settings the server already keeps', () => {
    mergeServerPrefs({ theme: 'dark' });
    expect(welcomeDue()).toBe(false);
  });

  it('opens again from the help menu, once at a time', () => {
    setup();
    expect(MENUS.find(([name]) => name === 'help')![1]).toContain('welcome');
    actions.welcome!.run();
    actions.welcome!.run();
    expect(winStack.map((w) => w.title)).toEqual(['Willkommen bei CannonCommander']);
  });

  it('draws the master logo with its two cannons and a puff of smoke at each muzzle, sharing nothing with the page', () => {
    const svg = new DOMParser().parseFromString(welcomeLogo(), 'text/html').querySelector('svg')!;
    expect(svg.querySelectorAll('.wl-cannon--high, .wl-cannon--low')).toHaveLength(2);
    expect(svg.querySelectorAll('.wl-puff')).toHaveLength(2);
    expect(svg.querySelector('style, [id]')).toBeNull();
    expect(svg.getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps every shape of the master logo as it is drawn, in its colour and in its order', () => {
    const master = new DOMParser().parseFromString(raw, 'image/svg+xml');
    const fills = new Map([...master.querySelector('style')!.textContent!.matchAll(/\.([\w-]+)\s*\{\s*fill:\s*([^;}\s]+)/g)].map((m) => [m[1], m[2]]));
    const shape = (el: Element) => [el.tagName.toLowerCase(), el.getAttribute('d') ?? el.getAttribute('points') ?? el.getAttribute('r')];
    const drawn = [...master.querySelectorAll('path, polygon, rect, circle')].map((el) => [...shape(el), fills.get(el.getAttribute('class')!)]);
    const svg = new DOMParser().parseFromString(welcomeLogo(), 'text/html').querySelector('svg')!;
    const kept = [...svg.querySelectorAll('path, polygon, rect, circle')].filter((el) => !el.closest('.wl-puff, [data-part="flash"]'));
    expect(kept.map((el) => [...shape(el), el.getAttribute('fill')])).toEqual(drawn);
  });

  it('brings the logo together from its depths, the frame at the back and the balls nearest, standing free', () => {
    const svg = new DOMParser().parseFromString(welcomeLogo(), 'text/html').querySelector('svg')!;
    expect(svg.getAttribute('class')).toBe('glim-art glim-art-scene');
    const layers = [...svg.querySelectorAll('[data-part]')].map((p) => `${p.getAttribute('data-part')} ${p.getAttribute('class')}`);
    expect(layers).toEqual([
      'frame glim-art-l1', 'barrel glim-art-l2', 'bands glim-art-l3', 'ball glim-art-l4',
      'barrel glim-art-l2', 'bands glim-art-l3', 'ball glim-art-l4', 'flash glim-art-l5', 'flash glim-art-l5',
    ]);
    expect(svg.querySelectorAll('[data-part] [data-part]')).toHaveLength(0);
    expect(svg.querySelectorAll('[data-part="bands"] > .glim-art-pop')).toHaveLength(8);
    expect(svg.querySelectorAll('[data-part="ball"] > .glim-art-pop')).toHaveLength(2);
    expect(svg.querySelectorAll('[data-part="flash"] > .glim-art-burst > .glim-art-fill-accent')).toHaveLength(2);
  });

  it('kicks each cannon back on its own, leaving the balls where they flew', () => {
    const svg = new DOMParser().parseFromString(welcomeLogo(), 'text/html').querySelector('svg')!;
    const cannons = [...svg.querySelectorAll('.wl-cannon')];
    expect(cannons).toHaveLength(2);
    for (const c of cannons) {
      expect(c.querySelector('.wl-cannon, [data-part="ball"]')).toBeNull();
      expect(c.querySelectorAll('[data-part="barrel"]')).toHaveLength(1);
    }
  });
});
