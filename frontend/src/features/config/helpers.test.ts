import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { addMessages } from '@/i18n';
import de from './de.json';
import setup from '.';
import Info from './tabs/Info.vue';

const { api } = vi.hoisted(() => ({
  api: { app: vi.fn(), system: vi.fn(), checkUpdate: vi.fn(), restart: vi.fn(), modules: vi.fn(), fetchModules: vi.fn() },
}));
vi.mock('@/api/admin', async (original) => {
  const real = await original<typeof import('@/api/admin')>();
  return { ...real, admin: { ...real.admin, ...api } };
});

const system = (deployment: 'container' | 'desktop') => ({
  version: '1.4.0', release: true, deployment, go: '', os: 'windows', arch: 'amd64', started: 0, uptime: 0,
  tools: { ffmpeg: { available: true, version: '9.0.2', path: 'ffmpeg' }, '7zz': { available: false }, mutool: { available: false }, gs: { available: true, version: '10.08.0', path: 'gswin64c' } },
  unraid: { available: false, socket: false }, features: {}, parleyport: 'v1.6.7',
});
const idle = { offered: true, running: false, fraction: 0, ready: false, failed: false };

beforeAll(() => {
  setActivePinia(createPinia());
  addMessages('config', { de });
  setup();
});

beforeEach(() => {
  vi.clearAllMocks();
  api.app.mockRejectedValue(new Error('not needed'));
  api.checkUpdate.mockResolvedValue(null);
});

let app: ReturnType<typeof createApp> | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = '';
  vi.useRealTimers();
});

async function mount() {
  app = createApp(Info);
  app.mount(document.body.appendChild(document.createElement('div')));
  for (let i = 0; i < 6; i++) await nextTick();
}
const rows = () => [...document.querySelectorAll('[data-glim="InfoComponentsCard"] .glim-version-row')];
const nameOf = (r: Element) => r.querySelector('.glim-version-part')?.textContent?.trim();
const row = (label: string) => rows().find((r) => nameOf(r) === label);

describe('the components card', () => {
  it('lists the bundled programs by name, then ParleyPort and GlimStone, each number a plain link', async () => {
    const container = system('container');
    api.system.mockResolvedValue({ ...container, tools: { ...container.tools, rar: { available: true, version: '7.23', path: 'rar' } } });
    api.modules.mockRejectedValue(new Error('desktopOnly'));
    await mount();
    expect(rows().map(nameOf)).toEqual(['7-Zip', 'ffmpeg', 'Ghostscript', 'MuPDF', 'RAR', 'rclone', 'ParleyPort', 'GlimStone']);
    const ffmpeg = row('ffmpeg')!.querySelector('.glim-version-number')!;
    expect([ffmpeg.tagName, ffmpeg.textContent, ffmpeg.getAttribute('href')]).toEqual(['A', '9.0.2', 'https://ffmpeg.org/download.html#releases']);
    expect(row('RAR')!.querySelector('.glim-version-number')?.getAttribute('href')).toBe('https://www.rarlab.com/download.htm');
    expect(row('ParleyPort')!.querySelector('.glim-version-number')?.textContent).toBe('1.6.7');
    expect(row('GlimStone')!.querySelector('.glim-version-number')?.getAttribute('href')).toBe('https://github.com/junkerderprovinz/glimstone/releases/latest');
  });

  it('says what a component is in its (i), ending with a full stop, and never in a line under its name', async () => {
    api.system.mockResolvedValue(system('desktop'));
    api.modules.mockResolvedValue(idle);
    await mount();
    for (const r of rows()) {
      const tip = r.querySelector('.glim-info-icon')?.getAttribute('aria-label') ?? '';
      expect(tip, nameOf(r)).toMatch(/\.$/);
      expect(r.querySelector('.glim-version-name')!.children, nameOf(r)).toHaveLength(2);
    }
  });

  it('names each program with its version and offers a download for the missing ones in the desktop app', async () => {
    api.system.mockResolvedValue(system('desktop'));
    api.modules.mockResolvedValue(idle);
    await mount();
    expect(row('ffmpeg')?.textContent).toContain('9.0.2');
    expect(row('ffmpeg')?.querySelector('button')).toBeNull();
    expect(row('7-Zip')?.querySelector('button')?.textContent).toContain('Herunterladen');
    expect(row('MuPDF')?.querySelector('button')?.textContent).toContain('Herunterladen');
    expect(row('Ghostscript')?.textContent).toContain('10.08.0');
  });

  it('leaves rclone and the computer\'s own RAR out of the desktop app', async () => {
    const desktop = system('desktop');
    api.system.mockResolvedValue({ ...desktop, tools: { ...desktop.tools, rar: { available: true, version: '7.23', path: 'Rar.exe' } } });
    api.modules.mockResolvedValue(idle);
    await mount();
    expect(rows().map(nameOf)).toEqual(['7-Zip', 'ffmpeg', 'Ghostscript', 'MuPDF', 'ParleyPort', 'GlimStone']);
  });

  it('names PommelPorter in an app that comes in an installer', async () => {
    api.system.mockResolvedValue({ ...system('desktop'), installer: 'v1.3.5' });
    api.modules.mockResolvedValue(idle);
    await mount();
    expect(rows().map(nameOf)).toEqual(['7-Zip', 'ffmpeg', 'Ghostscript', 'MuPDF', 'PommelPorter', 'ParleyPort', 'GlimStone']);
    expect(row('PommelPorter')!.querySelector('.glim-version-number')?.textContent).toBe('1.3.5');
  });

  it('leaves RAR out of an image without it', async () => {
    api.system.mockResolvedValue(system('container'));
    api.modules.mockRejectedValue(new Error('desktopOnly'));
    await mount();
    expect(row('RAR')).toBeUndefined();
  });

  it('offers no download in the container, whose image brings the programs', async () => {
    api.system.mockResolvedValue(system('container'));
    api.modules.mockRejectedValue(new Error('desktopOnly'));
    await mount();
    expect(row('7-Zip')?.querySelector('.glim-version-status')?.textContent).toBe('Nicht gefunden');
    expect(row('7-Zip')?.querySelector('button')).toBeNull();
  });

  it('follows the download and then offers the restart that puts the programs to work', async () => {
    vi.useFakeTimers();
    api.system.mockResolvedValue(system('desktop'));
    api.modules.mockResolvedValue(idle);
    await mount();
    api.fetchModules.mockResolvedValue({ ...idle, running: true, fraction: 0.42 });
    row('7-Zip')!.querySelector('button')!.click();
    for (let i = 0; i < 4; i++) await nextTick();
    expect(api.fetchModules).toHaveBeenCalledTimes(1);
    expect(row('7-Zip')?.querySelector('.glim-version-status')?.textContent).toContain('42 % geladen');

    api.modules.mockResolvedValue({ ...idle, fraction: 1, ready: true });
    await vi.advanceTimersByTimeAsync(1000);
    for (let i = 0; i < 4; i++) await nextTick();
    const restart = row('MuPDF')!.querySelector('button')!;
    expect(restart.textContent).toContain('Zum Nutzen neu starten');
    restart.click();
    expect(api.restart).toHaveBeenCalledTimes(1);
  });
});
