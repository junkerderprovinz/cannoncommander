import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { api } from '@/api/client';
import { host } from '@/core/host';
import { isHead, menuState, type MenuItem, type Resolved } from '@/core/menu';
import { prefs, PREFS_KEY } from '@/core/prefs';
import { recordVisit } from '@/files/frequent';
import Sidebar from '@/files/Sidebar.vue';
import { addMessages } from '@/i18n';
import de from './de.json';
import setup from './desktop';
import en from './en.json';
import { places } from './store';

addMessages('places', { de, en });
let app: ReturnType<typeof createApp> | undefined;

beforeAll(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
  setup();
});

beforeEach(async () => {
  const pinia = createPinia();
  setActivePinia(pinia);
  vi.spyOn(api, 'fsTree').mockResolvedValue({ path: '/', items: [] });
  Object.assign(host, { desktop: true });
  places.folders = [{ kind: 'home', path: '/home/jdp' }, { kind: 'downloads', path: '/home/jdp/Downloads' }, { kind: 'music', path: '/home/jdp/Musik' }];
  prefs.hiddenPlaces = [];
  localStorage.clear();
  recordVisit('/srv/filme');
  app = createApp(Sidebar).use(pinia);
  app.mount(document.body.appendChild(document.createElement('div')));
  await nextTick();
});
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = '';
  menuState.list = null;
  places.folders = [];
  Object.assign(host, { desktop: false });
  vi.restoreAllMocks();
});

const rightClick = (el: Element | null) => el!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
const labelOf = (it: Resolved) => (typeof it === 'object' && !isHead(it) ? (typeof it.label === 'function' ? it.label() : it.label) : undefined);
const pick = (label: string) => {
  const it = menuState.list!.find((k) => labelOf(k) === label) as MenuItem | undefined;
  expect(it, label).toBeDefined();
  (it!.run as () => void)();
};
const knownRows = () => [...document.querySelectorAll<HTMLElement>('[data-place]')].map((el) => el.dataset.place);
const plusMenu = async () => {
  document.querySelector<HTMLElement>('.side-add')!.click();
  await nextTick();
  return menuState.list!;
};
const hiddenNames = (list: Resolved[]) => {
  const at = list.findIndex((it) => isHead(it) && it.head === 'Ausgeblendet');
  return at < 0 ? [] : list.slice(at + 1).map(labelOf);
};

describe('the fixed rows of the shortcuts', () => {
  it('let a known folder go from its menu and bring it back in its place from the plus button', async () => {
    rightClick(document.querySelector('[data-place="downloads"]'));
    pick('Aus der Seitenleiste lösen');
    await nextTick();
    expect(knownRows()).toEqual(['home', 'music']);
    expect(prefs.hiddenPlaces).toEqual(['downloads']);
    expect(JSON.parse(localStorage.getItem(PREFS_KEY)!).hiddenPlaces).toEqual(['downloads']);

    expect(hiddenNames(await plusMenu())).toEqual(['Downloads']);
    pick('Downloads');
    await nextTick();
    expect(knownRows()).toEqual(['home', 'downloads', 'music']);
    expect(prefs.hiddenPlaces).toEqual([]);
  });

  it('let the trash go by its pin and bring it back', async () => {
    const trash = () => document.querySelector('[data-run="openTrash"]');
    trash()!.closest('.glim-nav-row')!.querySelector<HTMLElement>('.unpin')!.click();
    await nextTick();
    expect(trash()).toBeNull();
    expect(hiddenNames(await plusMenu())).toEqual(['Papierkorb']);
    pick('Papierkorb');
    await nextTick();
    expect(trash()).not.toBeNull();
  });

  it('let the folders used last go from their menu and bring them back', async () => {
    const recent = () => document.querySelector('[data-recent]');
    expect(recent()).not.toBeNull();
    rightClick(recent());
    pick('Aus der Seitenleiste lösen');
    await nextTick();
    expect(recent()).toBeNull();
    expect(hiddenNames(await plusMenu())).toEqual(['Zuletzt verwendet']);
    pick('Zuletzt verwendet');
    await nextTick();
    expect(recent()).not.toBeNull();
  });

  it('list what is hidden in the order of the sidebar, below the way to add the current folder', async () => {
    prefs.hiddenPlaces = ['recent', 'trash', 'music', 'home'];
    await nextTick();
    const list = await plusMenu();
    expect(labelOf(list[0]!)).toBe('Aktuellen Ordner als Verknüpfung anlegen');
    expect(hiddenNames(list)).toEqual(['Persönlicher Ordner', 'Musik', 'Papierkorb', 'Zuletzt verwendet']);
  });

  it('leave the plus button to add the current folder while nothing is hidden', async () => {
    document.querySelector<HTMLElement>('.side-add')!.click();
    await nextTick();
    expect(menuState.list).toBeNull();
  });

  it('carry a pin on every known folder', () => {
    expect(document.querySelectorAll('[data-hide="home"], [data-hide="downloads"], [data-hide="music"]')).toHaveLength(3);
  });
});
