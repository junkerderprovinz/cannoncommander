import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { toItem } from '@/api/client';
import { useListing } from '@/stores/listing';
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
