import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp, nextTick } from 'vue';
import { host } from '@/core/host';
import { prefs } from '@/core/prefs';
import { places } from '@/features/places/store';
import { winStack } from '@/core/windows';
import { useListing } from '@/stores/listing';
import { endDriveName, isDrive, nameDrive, namingDrive, renameDrive, sourceDrive } from './driveNames';
import DriveNameField from './DriveNameField.vue';

beforeEach(() => {
  setActivePinia(createPinia());
  prefs.driveNames = {};
  winStack.splice(0);
  useListing().trees.set('/', [{ name: 'D', path: '/D', hasDirs: true, kind: 'fixed', label: 'Volume (D:)' }, { name: 'net', path: '/net', hasDirs: true }]);
});

describe('the name of a drive', () => {
  it('is kept with the settings by the path of the drive and given back when emptied', () => {
    nameDrive('/D', 'Daten');
    nameDrive('/E', 'Stick');
    expect(prefs.driveNames).toEqual({ '/D': 'Daten', '/E': 'Stick' });
    nameDrive('/D', '');
    expect(prefs.driveNames).toEqual({ '/E': 'Stick' });
  });

  it('belongs to drives only', () => {
    expect([isDrive('/D'), isDrive('/net'), isDrive('/D/Fotos')]).toEqual([true, false, false]);
  });

  it('belongs to a drive the drives card shows wherever the system mounted it', () => {
    places.volumes = [{ id: 'sdb1', path: '/run/media/jdp/URLAUB', kind: 'removable' }];
    expect(isDrive('/run/media/jdp/URLAUB')).toBe(true);
    places.volumes = [];
  });

  it('can be given to a source of the settings that is a whole drive', () => {
    Object.assign(host, { desktop: true, os: 'windows' });
    expect([sourceDrive('D:\\'), sourceDrive('d:'), sourceDrive('D:\\Fotos'), sourceDrive('E:\\')]).toEqual(['/D', '/D', null, null]);
    Object.assign(host, { desktop: false, os: '' });
    expect(sourceDrive('/D')).toBeNull();
  });

  it('is typed where it was asked for and opens no window', () => {
    renameDrive('/D', 'tree');
    expect(winStack).toHaveLength(0);
    expect([namingDrive('/D', 'tree'), namingDrive('/D', 'drives'), namingDrive('/E', 'tree')]).toEqual([true, false, false]);
  });
});

describe('the field for the name of a drive', () => {
  let app: ReturnType<typeof createApp> | undefined;
  const mount = (path = '/D') => {
    renameDrive(path, 'tree');
    app = createApp(DriveNameField, { path });
    app.mount(document.body.appendChild(document.createElement('div')));
    return document.querySelector<HTMLInputElement>('.rn-field')!;
  };
  const press = (el: HTMLElement, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  afterEach(() => {
    app?.unmount();
    endDriveName();
    document.body.innerHTML = '';
  });

  it('starts with all of the name the drive shows, without its letter', async () => {
    const el = mount();
    await nextTick();
    expect(el.value).toBe('Volume');
    expect([el.selectionStart, el.selectionEnd]).toEqual([0, 6]);
    expect(document.activeElement).toBe(el);
  });

  it('starts from a name the drive was given', () => {
    prefs.driveNames = { '/D': 'Daten' };
    expect(mount().value).toBe('Daten');
  });

  it('starts from the drives card name of a drive the tree does not show', () => {
    places.volumes = [{ id: 'x', path: '/X', kind: 'network', remote: '\\\\BOTTICH\\download' }];
    expect(mount('/X').value).toBe('download (\\\\BOTTICH)');
    places.volumes = [];
  });

  it('keeps the new name on Enter and closes', () => {
    const el = mount();
    el.value = ' NAS Medien ';
    press(el, 'Enter');
    expect(prefs.driveNames).toEqual({ '/D': 'NAS Medien' });
    expect(namingDrive('/D', 'tree')).toBe(false);
  });

  it('keeps the new name when it loses the focus', () => {
    const el = mount();
    el.value = 'NAS Medien';
    el.dispatchEvent(new FocusEvent('blur'));
    expect(prefs.driveNames).toEqual({ '/D': 'NAS Medien' });
  });

  it('leaves the name as it was on Escape', () => {
    const el = mount();
    el.value = 'NAS Medien';
    press(el, 'Escape');
    expect(prefs.driveNames).toEqual({});
    expect(namingDrive('/D', 'tree')).toBe(false);
  });

  it('stores nothing for the name the drive already shows', () => {
    press(mount(), 'Enter');
    expect(prefs.driveNames).toEqual({});
  });

  it('gives the drive its usual name back when emptied', () => {
    prefs.driveNames = { '/D': 'Daten', '/E': 'Stick' };
    const el = mount();
    el.value = '  ';
    press(el, 'Enter');
    expect(prefs.driveNames).toEqual({ '/E': 'Stick' });
  });
});
