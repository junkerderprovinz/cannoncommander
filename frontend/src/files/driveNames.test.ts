import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';
import { host } from '@/core/host';
import { prefs } from '@/core/prefs';
import { places } from '@/features/places/store';
import { winStack } from '@/core/windows';
import { useListing } from '@/stores/listing';
import { isDrive, nameDrive, renameDrive, sourceDrive } from './driveNames';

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

  it('is asked for in a window that starts from the name the drive shows', () => {
    renameDrive('/D');
    const st = (winStack.at(-1)!.props as { st: { name: string } }).st;
    expect(st.name).toBe('Volume');
    winStack.at(-1)!.foot.at(-1)!.run!(document.body);
    expect(prefs.driveNames).toEqual({});
    renameDrive('/D');
    const next = winStack.at(-1)!;
    (next.props as { st: { name: string } }).st.name = ' NAS Medien ';
    next.foot.at(-1)!.run!(document.body);
    expect(prefs.driveNames).toEqual({ '/D': 'NAS Medien' });
  });
});
