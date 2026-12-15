import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import type { FoundOffice, OfficeKind } from '@/api/admin';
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

const EURO: FoundOffice = { id: 'e1', kind: 'eurooffice', name: 'euro-office', url: 'http://tower.lan:9900', reachable: true, secret: 'found' };
async function open(props: { selected?: OfficeKind; url?: string; edit?: boolean; found?: FoundOffice[] } = {}) {
  const events = { join: vi.fn(), save: vi.fn(), close: vi.fn() };
  app = createApp({ render: () => h(OfficeWin, { selected: 'none', found: [EURO], ...props, onJoin: events.join, onSave: events.save, onClose: events.close }) });
  app.mount(document.body.appendChild(document.createElement('div')));
  await settle();
  return events;
}
const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await nextTick();
  }
};
const footButton = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.glim-modal-foot button')].find((b) => b.textContent?.trim() === label);
const type = async (sel: string, text: string) => {
  const input = document.querySelector<HTMLInputElement>(`${sel} input, input${sel}`)!;
  input.value = text;
  input.dispatchEvent(new Event('input'));
  await settle();
};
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

  it('connects a suite Docker runs here on the first click', async () => {
    const events = await open();
    tile('Euro-Office')!.click();
    await settle();
    expect(events.join).toHaveBeenCalledWith(EURO);
    expect(events.close).toHaveBeenCalled();
  });

  it('asks a suite nothing runs for here for its address and its secret, in the same window', async () => {
    const events = await open();
    tile('OnlyOffice')!.click();
    await settle();
    expect(document.querySelector('#a-oosecret')).not.toBeNull();
    expect(document.querySelector('.glim-subcard')).toBeNull();
    expect(document.querySelector('[data-picked]')?.textContent).toContain('OnlyOffice');
    expect(document.querySelector('[data-picked] svg')).not.toBeNull();
    await type('#a-oourl', 'http://nas.lan:9900');
    await type('#a-oosecret', 'geheim');
    footButton('Connect')!.click();
    await settle();
    expect(events.save).toHaveBeenCalledWith({ kind: 'onlyoffice', url: 'http://nas.lan:9900', secret: 'geheim' });
  });

  it('does not go on without an address', async () => {
    const events = await open();
    tile('Collabora Online')!.click();
    await settle();
    expect(document.querySelector('#a-oosecret')).toBeNull();
    footButton('Connect')!.click();
    await settle();
    expect(events.save).not.toHaveBeenCalled();
  });

  it('opens on the connected suite\'s address to edit it', async () => {
    const events = await open({ selected: 'collabora', url: 'https://office.tower.lan', edit: true });
    expect(document.querySelector<HTMLInputElement>('#a-oourl input, input#a-oourl')?.value).toBe('https://office.tower.lan');
    footButton('Connect')!.click();
    await settle();
    expect(events.save).toHaveBeenCalledWith({ kind: 'collabora', url: 'https://office.tower.lan', secret: '' });
  });
});
