import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { OfficeKind } from '@/api/admin';
import { addMessages, setLanguage } from '@/i18n';
import en from '../en.json';
import OfficeWin from './OfficeWin.vue';

beforeAll(() => {
  addMessages('config', { en });
  setLanguage('en');
});

let app: ReturnType<typeof createApp> | undefined;
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = '';
});

async function open(selected: OfficeKind = 'none') {
  const events = { pick: vi.fn(), close: vi.fn() };
  app = createApp({ render: () => h(OfficeWin, { selected, onPick: events.pick, onClose: events.close }) });
  app.mount(document.body.appendChild(document.createElement('div')));
  await nextTick();
  return events;
}
const tile = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button.glim-readme-btn')].find((b) => b.querySelector('.glim-readme-btn-name')?.textContent === name);

describe('the window that picks the office suite', () => {
  it('shows every suite as a tile with its mark, without a search or a tile for none', async () => {
    await open();
    const names = [...document.querySelectorAll('.glim-readme-btn-name')].map((b) => b.textContent?.trim());
    expect(names.sort()).toEqual(['Collabora Online', 'Euro-Office', 'OnlyOffice']);
    expect(tile('Collabora Online')!.querySelector('svg')).not.toBeNull();
    expect(document.querySelector('.cc-pick-plain')).not.toBeNull();
  });

  it('marks Euro-Office with the twelve stars of its own icon', async () => {
    await open();
    expect(tile('Euro-Office')!.querySelector('svg')!.outerHTML).toContain('var(--mark-cut, #fc0)');
  });

  it('hands over the suite picked', async () => {
    const events = await open();
    tile('Euro-Office')!.click();
    await nextTick();
    expect(events.pick).toHaveBeenCalledWith('eurooffice');
  });
});
