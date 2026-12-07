import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { toItem } from '@/api/client';
import { useListing } from '@/stores/listing';
import { Columns } from './columns';
import { endDriveName, namingDrive, panelPlace, renameDrive } from './driveNames';
import { toEntry } from './entries';
import ListItem from './ListItem.vue';

const drive = toEntry(toItem({ name: 'D', dir: true, size: 0, mtime: '2026-11-08T10:00:00Z', mode: '755' }));
let app: ReturnType<typeof createApp> | undefined;

const mount = (view: string) => {
  const pinia = createPinia();
  setActivePinia(pinia);
  useListing().trees.set('/', [{ name: 'D', path: '/D', hasDirs: true, kind: 'fixed', label: 'Volume (D:)' }]);
  app = createApp({ render: () => h(ListItem, { k: drive, idx: 0, view, path: '/', marked: false, cursor: true, renaming: namingDrive('/D', panelPlace(0)) }) }).use(pinia);
  app.mount(document.body.appendChild(document.createElement('div')));
};
beforeEach(() => endDriveName());
afterEach(() => {
  app?.unmount();
  endDriveName();
  document.body.innerHTML = '';
});

describe('a drive in a panel', () => {
  for (const view of ['drives', 'details']) {
    it(`takes its own name in a field in its row in the ${view} view`, async () => {
      mount(view);
      expect(document.querySelector('.rn-field')).toBeNull();
      renameDrive('/D', panelPlace(0));
      await nextTick();
      expect(document.querySelector<HTMLInputElement>('.row .rn-field')?.value).toBe('Volume');
    });
  }
});

describe('a row whose folder puts a column before the name', () => {
  afterEach(() => Columns.reset());

  it('draws the cells in that order with the glyph inside the name', () => {
    setActivePinia(createPinia());
    Columns.put('/mnt/user/musik', { columns: ['track', 'name', 'size'] });
    const song = { ...toEntry(toItem({ name: '01 Here with Me.flac', dir: false, size: 3000, mtime: '2026-11-08T10:00:00Z', mode: '644' })), meta: { track: 1 } };
    app = createApp({ render: () => h(ListItem, { k: song, idx: 0, view: 'details', path: '/mnt/user/musik/Dido', marked: false, cursor: false }) });
    app.mount(document.body.appendChild(document.createElement('div')));
    const cells = [...document.querySelector('.row')!.children];
    expect(cells.map((c) => c.classList.contains('name'))).toEqual([false, true, false]);
    expect(cells[0]!.textContent).toBe('1');
    expect(cells[1]!.querySelector('.glyph')).not.toBeNull();
    expect(cells[1]!.querySelector('.t')!.textContent).toBe('01 Here with Me.flac');
  });
});
