import { componentText } from '@glimstone/core';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick, type Component } from 'vue';
import { addMessages, setLanguage } from '@/i18n';
import de from './de.json';
import setup from '.';
import Info from './tabs/Info.vue';
import System from './tabs/System.vue';

const { api, settings, system } = vi.hoisted(() => ({
  api: { app: vi.fn(), system: vi.fn(), checkUpdate: vi.fn(), saveApp: vi.fn(), restart: vi.fn() },
  settings: (autoUpdate: boolean) => ({
    office: { kind: 'none', url: '' }, arrowloop: { url: '' }, previews: { thumbs: true, video: false }, webdav: false, terminal: false,
    remotes: { automount: true, cache: 'off', cacheSize: 0 }, updates: { autoUpdate }, logLevel: 'info',
  }),
  system: (more: Record<string, unknown> = {}) => ({
    version: '1.0.0', release: true, deployment: 'container', go: '', os: 'linux', arch: '', started: 0, uptime: 0, tools: {}, unraid: { available: false, socket: false }, features: {}, ...more,
  }),
}));
vi.mock('@/api/admin', async (original) => {
  const real = await original<typeof import('@/api/admin')>();
  return { ...real, admin: { ...real.admin, ...api } };
});

const RELEASE = 'https://github.com/junkerderprovinz/cannoncommander/releases/tag/v1.1.0';
const words = componentText('de').versionCard;

beforeAll(() => {
  setLanguage('de');
  setActivePinia(createPinia());
  addMessages('config', { de });
  setup();
});

beforeEach(() => {
  vi.clearAllMocks();
  api.system.mockResolvedValue(system());
  api.checkUpdate.mockResolvedValue({ version: '1.0.0', latest: '1.1.0', updateAvailable: true, releaseUrl: RELEASE });
  api.saveApp.mockImplementation(async (change: { updates?: { autoUpdate: boolean } }) => settings(change.updates?.autoUpdate ?? true));
});

let app: ReturnType<typeof createApp> | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

async function mount(tab: Component) {
  app = createApp(tab);
  app.mount(document.body.appendChild(document.createElement('div')));
  for (let i = 0; i < 8; i++) await nextTick();
}
const card = () => document.querySelector<HTMLElement>('[data-glim="InfoVersionCard"]')!;
const switches = () => [...card().querySelectorAll<HTMLButtonElement>('[role="switch"]')];
const labels = () => [...card().querySelectorAll('.glim-field-row-label')].map((l) => l.textContent?.trim());
const buttons = () => [...card().querySelectorAll<HTMLButtonElement>('.glim-version-actions button')];
const button = (label: string) => buttons().find((b) => b.textContent?.includes(label));

describe('the version card', () => {
  it('holds one switch, Automatisch aktualisieren, and no second one that only looks', async () => {
    api.system.mockResolvedValue(system({ deployment: 'desktop', os: 'windows' }));
    api.app.mockResolvedValue(settings(true));
    await mount(Info);
    expect(labels()).toEqual([words.auto]);
    expect(switches()).toHaveLength(1);
    expect(document.body.textContent).not.toContain(words.autoCheck);
  });

  it('looks for updates as the page opens while the switch is on in the desktop app', async () => {
    api.system.mockResolvedValue(system({ deployment: 'desktop', os: 'windows' }));
    api.app.mockResolvedValue(settings(true));
    await mount(Info);
    expect(api.checkUpdate).toHaveBeenCalledTimes(1);
    expect(switches()[0]!.getAttribute('aria-checked')).toBe('true');
  });

  it('leaves GitHub alone while the switch is off, and looks at once when it is turned on', async () => {
    api.system.mockResolvedValue(system({ deployment: 'desktop', os: 'windows' }));
    api.app.mockResolvedValue(settings(false));
    await mount(Info);
    expect(api.checkUpdate).not.toHaveBeenCalled();
    switches()[0]!.click();
    for (let i = 0; i < 4; i++) await nextTick();
    expect(api.saveApp).toHaveBeenCalledWith({ updates: { autoUpdate: true } });
    expect(api.checkUpdate).toHaveBeenCalledTimes(1);
  });

  it('refuses the switch in a container and says why, while a check by hand still works', async () => {
    api.checkUpdate.mockResolvedValue({ version: '1.0.0', latest: '1.0.0', updateAvailable: false, releaseUrl: RELEASE });
    api.app.mockResolvedValue(settings(false));
    await mount(Info);
    const only = switches()[0]!;
    expect(switches()).toHaveLength(1);
    expect(only.getAttribute('aria-checked')).toBe('false');
    expect(only.getAttribute('aria-disabled')).toBe('true');
    expect(card().querySelector('.glim-toggle-refusal')?.textContent).toBe(de.app.autoUpdateTip);
    only.click();
    await nextTick();
    expect(api.saveApp).not.toHaveBeenCalled();
    expect(api.checkUpdate).toHaveBeenCalledTimes(1);
    button(words.check)!.click();
    for (let i = 0; i < 4; i++) await nextTick();
    expect(api.checkUpdate).toHaveBeenCalledTimes(2);
  });

  it('looks once as the page opens in a container, so it can say that a new version is out', async () => {
    api.app.mockResolvedValue(settings(false));
    await mount(Info);
    expect(api.checkUpdate).toHaveBeenCalledTimes(1);
    expect(card().textContent).toContain('1.1.0');
  });

  it('refuses the switch in a Flatpak with the software centre as the reason', async () => {
    api.system.mockResolvedValue(system({ deployment: 'desktop', flatpak: true }));
    api.app.mockResolvedValue(settings(false));
    await mount(Info);
    expect(switches()[0]!.getAttribute('aria-disabled')).toBe('true');
    expect(card().querySelector('.glim-toggle-refusal')?.textContent).toBe(de.app.autoUpdateFlatpakTip);
  });

  it('puts the new version in the last row in place of the check, as plain text', async () => {
    api.app.mockResolvedValue(settings(false));
    await mount(Info);
    expect(card().querySelector('.glim-version-state')?.textContent).toContain(words.available('1.1.0'));
    expect(button(words.check)).toBeUndefined();
    expect([...card().querySelectorAll('a')].filter((a) => a.textContent?.includes('1.1.0'))).toEqual([]);
    const open = vi.fn();
    vi.stubGlobal('open', open);
    button(words.guide)!.click();
    expect(open).toHaveBeenCalledWith(RELEASE, '_blank', 'noopener');
  });

  it('offers a restart once the desktop app has the new version in place', async () => {
    api.system.mockResolvedValue(system({ deployment: 'desktop', os: 'windows' }));
    api.checkUpdate.mockResolvedValue({ version: '1.0.0', latest: '1.1.0', updateAvailable: true, releaseUrl: RELEASE, ready: '1.1.0' });
    api.app.mockResolvedValue(settings(true));
    await mount(Info);
    button(words.restart('1.1.0'))!.click();
    expect(api.restart).toHaveBeenCalledTimes(1);
  });

  it('shows the version as a plain link to its newest release, never as a button', async () => {
    api.app.mockResolvedValue(settings(false));
    await mount(Info);
    const number = card().querySelector<HTMLAnchorElement>('.glim-version-head .glim-version-number')!;
    expect(number.tagName).toBe('A');
    expect(number.textContent).toBe('1.0.0');
    expect(number.getAttribute('href')).toBe('https://github.com/junkerderprovinz/cannoncommander/releases/latest');
    expect(number.className).not.toMatch(/glim-btn|glim-pill|glim-badge/);
  });

  it('keeps What\'s new in the button row', async () => {
    api.checkUpdate.mockResolvedValue({ version: '1.0.0', latest: '1.0.0', updateAvailable: false, releaseUrl: RELEASE });
    api.app.mockResolvedValue(settings(false));
    await mount(Info);
    expect(buttons().map((b) => b.textContent?.trim().split(' · ')[0])).toEqual([words.whatsNew, words.check]);
  });

  it('leaves the service line without a call to restart', async () => {
    api.app.mockResolvedValue({ ...settings(false), restartNeeded: true });
    await mount(System);
    expect(document.body.textContent).not.toContain('Neustart nötig');
  });
});
