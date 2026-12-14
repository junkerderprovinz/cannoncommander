import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { type SavedSearch, type SearchQuery, tools } from '@/api/tools';
import { winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import { BLANK, useSearch } from '@/stores/search';
import de from './de.json';
import en from './en.json';
import { openSaved, renameSaved, saveSearch } from './saved';

addMessages('search', { de, en });

const panel = reactive({ tabs: [{ path: '/mnt/user/filme', smart: null as number | null }], cur: 0 });
const go = vi.fn(async (path: string) => { panel.tabs[panel.cur]!.path = path; panel.tabs[panel.cur]!.smart = null; });
vi.mock('@/stores/panels', () => ({
  usePanels: () => ({ active: 0, P: () => panel, T: () => panel.tabs[panel.cur]!, go }),
  newTab: (path: string) => ({ path, smart: null }),
}));
vi.mock('@/core/views', () => ({ view: { id: 'files' }, go: vi.fn() }));

const mkv: SavedSearch = { id: 7, name: 'Filme', query: { ...BLANK, name: '*.mkv', in: '/mnt/user/download' } };
let asked: SearchQuery[] = [];

beforeEach(() => {
  setActivePinia(createPinia());
  Object.assign(panel, { tabs: [{ path: '/mnt/user/filme', smart: null }], cur: 0 });
  go.mockClear();
  asked = [];
  vi.spyOn(tools, 'find').mockImplementation(async (q) => {
    asked.push(q);
    return { path: q.in, items: [], total: q.in === '/mnt/user/filme' ? 3 : 1, more: false, scanned: 0, pending: 0, unknown: [], indexed: true };
  });
});

describe('a saved search', () => {
  it('runs in the folder it is opened in, not the one it was saved in', async () => {
    await openSaved(mkv);
    expect(go).not.toHaveBeenCalled();
    expect(asked.map((q) => q.in)).toEqual(['/mnt/user/filme']);
    expect(panel.tabs[0]).toEqual({ path: '/mnt/user/filme', smart: 7 });
  });

  it('opens in a new tab on the same folder', async () => {
    await openSaved(mkv, true);
    expect(panel.tabs.map((t) => t.path)).toEqual(['/mnt/user/filme', '/mnt/user/filme']);
    expect(panel.tabs[1]!.smart).toBe(7);
    expect(asked.map((q) => q.in)).toEqual(['/mnt/user/filme']);
  });
});

describe('the name of a saved search', () => {
  const top = () => winStack.at(-1)!;
  const typed = (name: string) => { (top().props!.st as { name: string }).name = name; };
  const verb = () => top().foot.find((f) => f.primary)!;
  const serien: SavedSearch = { id: 8, name: 'Serien', query: { ...BLANK, name: '*.mp4', in: '/mnt/user/download' } };
  beforeEach(() => {
    winStack.splice(0);
    useSearch().saved = [mkv, serien];
  });

  it('asks for it in a house window with a name to start from', () => {
    saveSearch({ ...BLANK, name: '*.iso', in: '/mnt/user' });
    expect(top()).toMatchObject({ house: 'name', props: { head: 'Wie soll die Suche heißen?', st: { name: '*.iso' } } });
  });

  it('keeps two saved searches from sharing a name', () => {
    saveSearch({ ...BLANK, name: '*.iso', in: '/mnt/user' });
    typed('Filme');
    expect(verb().disabled).toBe(true);
    expect(top().props!.st).toMatchObject({ why: 'Eine Suche mit diesem Namen gibt es schon' });
  });

  it('renames a saved search, which may keep its own name', () => {
    const renamed = vi.spyOn(useSearch(), 'rename').mockResolvedValue(undefined as never);
    renameSaved(serien);
    expect(top()).toMatchObject({ house: 'name', props: { head: 'Neuer Name für die Suche', st: { name: 'Serien', taken: false } } });
    typed('Serien 2026');
    verb().run!(document.body);
    expect(renamed).toHaveBeenCalledWith(serien, 'Serien 2026');
  });
});
