import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';
import { api } from '@/api/client';
import { host } from '@/core/host';
import { prefs } from '@/core/prefs';
import { endDriveName } from '@/files/driveNames';
import { driveMenu } from './actions';
import DrivesCard from './DrivesCard.vue';
import { places } from './store';

let app: ReturnType<typeof createApp> | undefined;

beforeEach(() => {
  const pinia = createPinia();
  setActivePinia(pinia);
  vi.spyOn(api, 'fsList').mockImplementation(async (path) => ({ path, items: [], etag: path }));
  vi.spyOn(api, 'fsTree').mockResolvedValue({ path: '/', items: [] });
  Object.assign(host, { desktop: true });
  places.volumes = [
    { id: 'x', path: '/X', kind: 'network', remote: '\\\\BOTTICH\\download' },
    { id: 'e', path: '/E', kind: 'removable', label: 'URLAUB', eject: true },
  ];
  prefs.driveNames = {};
  app = createApp(DrivesCard).use(pinia);
  app.mount(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  app?.unmount();
  endDriveName();
  document.body.innerHTML = '';
  places.volumes = [];
  Object.assign(host, { desktop: false });
  vi.restoreAllMocks();
});

describe('renaming a drive in the drives card', () => {
  it('turns its row into a field and opens no window', async () => {
    driveMenu(places.volumes[0]!).find((k) => k.id === 'driveRename')!.run!();
    await nextTick();
    const field = document.querySelector<HTMLInputElement>('#drives .rn-field')!;
    expect(field.value).toBe('download (\\\\BOTTICH)');
    expect(document.querySelectorAll('#drives .rn-field')).toHaveLength(1);
    expect(document.querySelector('.glim-window')).toBeNull();
    field.value = 'Downloads';
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await nextTick();
    expect(prefs.driveNames).toEqual({ '/X': 'Downloads' });
    expect(document.querySelector('#drives .rn-field')).toBeNull();
    expect(document.querySelector('[data-drive="x"]')?.textContent).toContain('Downloads (X:)');
  });
});
