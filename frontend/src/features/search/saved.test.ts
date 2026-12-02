import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { type SavedSearch, type SearchQuery, tools } from '@/api/tools';
import { BLANK } from '@/stores/search';
import { openSaved } from './saved';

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
