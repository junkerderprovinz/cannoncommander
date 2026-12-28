import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { prefs } from '@/core/prefs';
import type { WinEntry } from '@/core/windows';
import { REPO } from '@/features/config/support';
import { addMessages, setLanguage } from '@/i18n';
import en from '../en.json';
import { unseen } from '../help';
import NewsWin from './NewsWin.vue';

const { notes } = vi.hoisted(() => ({ notes: vi.fn() }));
vi.mock('@/api/admin', async (original) => {
  const real = await original<typeof import('@/api/admin')>();
  return { ...real, admin: { ...real.admin, releaseNotes: notes } };
});

const RUNNING = [
  '**TL;DR:** The manual comes in German too. Nothing to do on your side.',
  '',
  '## ✨ Added',
  '',
  '- **The manual in German.** Every page of the [documentation](https://junkerderprovinz.github.io/cannoncommander/) comes in German.',
  '- A [bad link](javascript:alert(1)) and `code` stay harmless.',
  '',
  '## 🐛 Fixed',
  '',
  '- **The conflict window keeps its spaces.**',
].join('\n');

beforeAll(() => {
  addMessages('config', { en });
  setLanguage('en');
});

beforeEach(() => {
  prefs.notesSeen = '';
  notes.mockResolvedValue([
    { version: 'v1.6.5', body: RUNNING },
    { version: 'v1.6.4', body: '## ⚡ Improved\n\n- Faster lists.' },
    { version: 'v1.6.3', body: '## 🐛 Fixed\n\n- A slip.' },
  ]);
});

let app: ReturnType<typeof createApp> | undefined;
afterEach(() => {
  app?.unmount();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

async function open(version = 'v1.6.5') {
  const win = { foot: [], close: vi.fn() } as unknown as WinEntry;
  app = createApp({ render: () => h(NewsWin, { win, version }) });
  app.mount(document.body.appendChild(document.createElement('div')));
  for (let i = 0; i < 5; i++) await nextTick();
  return win;
}
const running = () => document.querySelector<HTMLElement>('[data-release="v1.6.5"]')!;

describe('what is new', () => {
  it('shows the notes of the running release first, with its summary and headings', async () => {
    await open();
    expect(document.querySelector('[data-release]')).toBe(running());
    expect(running().querySelector('.glim-subcard-title')?.textContent).toBe('1.6.5');
    const summary = running().querySelector('p')!;
    expect(summary.querySelector('strong')?.textContent).toBe('TL;DR:');
    expect(summary.textContent).toContain('Nothing to do on your side.');
    expect([...running().querySelectorAll('h4')].map((h4) => h4.textContent)).toEqual(['✨ Added', '🐛 Fixed']);
    expect(running().querySelectorAll('li')).toHaveLength(3);
    expect(running().querySelector('li strong')?.textContent).toBe('The manual in German.');
  });

  it('turns only web addresses into links', async () => {
    await open();
    const links = [...running().querySelectorAll('a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://junkerderprovinz.github.io/cannoncommander/']);
    expect(links[0]!.target).toBe('_blank');
    expect(links[0]!.rel).toContain('noopener');
    expect(running().textContent).toContain('bad link');
    expect(running().querySelector('code')?.textContent).toBe('code');
  });

  it('folds the older releases below, newest first', async () => {
    await open();
    const older = [...document.querySelectorAll<HTMLElement>('[data-glim="Collapsible"]')];
    expect(older.map((o) => o.querySelector('.glim-disclosure-label')?.textContent)).toEqual(['1.6.4', '1.6.3']);
    expect(older.every((o) => o.querySelector('.glim-disclosure-trigger')?.getAttribute('aria-expanded') === 'false')).toBe(true);
    expect(older[0]!.querySelector('h4')?.textContent).toBe('⚡ Improved');
  });

  it('counts the running release as seen once its notes are open', async () => {
    expect(unseen('v1.6.5')).toBe(1);
    await open();
    expect(unseen('v1.6.5')).toBe(0);
    expect(unseen('v1.6.5-3-gabc1234')).toBe(0);
    expect(unseen('v1.7.0')).toBe(1);
  });

  it('leaves a build without a release number without a dot', () => {
    expect(unseen('dev-abc1234')).toBe(0);
    expect(unseen('')).toBe(0);
  });

  it('says so when the notes cannot be read', async () => {
    notes.mockRejectedValue(new Error('offline'));
    await open();
    expect(document.querySelector('[data-release]')).toBeNull();
    expect(document.body.textContent).toContain(en.news.failed);
  });

  it('leads to every release on GitHub and stays open', async () => {
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    const win = await open();
    const releases = win.foot.find((b) => b.g === 'IconGithub');
    expect(releases?.label).toBe(en.news.releases);
    expect(releases?.run?.(document.body)).toBe(false);
    expect(opened).toHaveBeenCalledWith(`${REPO}/releases`, '_blank', 'noopener');
  });
});
