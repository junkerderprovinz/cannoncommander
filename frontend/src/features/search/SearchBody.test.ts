import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type App, createApp, h, nextTick } from 'vue';
import { type Found, type SearchQuery, tools } from '@/api/tools';
import { win, winStack } from '@/core/windows';
import { loadFeatures } from '@/features';
import { setLanguage } from '@/i18n';
import en from './en.json';
import SearchBody from './SearchBody.vue';

const found = (more: Partial<Found> = {}): Found => ({ path: '/mnt/user', items: [], total: 0, more: false, scanned: 40, pending: 0, unknown: [], indexed: true, ...more });
const query = (name: string): SearchQuery => ({ name, text: '', in: '/mnt/user', hidden: false, min: '', max: '', when: 'any', type: 'all' });
let app: App | undefined;

beforeAll(() => {
  setLanguage('en');
  setActivePinia(createPinia());
  loadFeatures();
});
beforeEach(() => { winStack.splice(0); });
afterEach(() => {
  app?.unmount();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

async function search(name: string, answer: Found) {
  const find = vi.spyOn(tools, 'find').mockResolvedValue(answer);
  win({ title: 'Search', body: SearchBody });
  app = createApp({ render: () => h(SearchBody, { q: query(name), win: winStack.at(-1)!, close: () => {} }) });
  const el = document.body.appendChild(document.createElement('div'));
  app.mount(el);
  await vi.waitFor(() => expect(find).toHaveBeenCalled());
  await find.mock.results[0]!.value;
  await nextTick();
  return el.querySelector('.glim-empty .glim-empty-hint')?.textContent;
}

describe('a search without hits', () => {
  it('says that another folder or fewer conditions might find more', async () => {
    expect(await search('urlaub', found())).toBe(en.nothingHint);
  });

  it('names the fields it understands when it does not know one', async () => {
    expect(await search('colour:red', found({ unknown: ['colour'] }))).toBe(en.unknownHint);
  });
});
