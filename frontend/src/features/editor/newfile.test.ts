import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, toItem } from '@/api/client';
import { ops } from '@/api/ops';
import { run } from '@/core/actions';
import { host } from '@/core/host';
import { winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import { useListing } from '@/stores/listing';
import de from './de.json';
import en from './en.json';
import setup from './index';

addMessages('editor', { de, en });

beforeEach(async () => {
  setActivePinia(createPinia());
  history.replaceState(null, '', '/#/home/jdp');
  winStack.splice(0);
  vi.spyOn(api, 'fsList').mockImplementation(async (path) => ({ path, items: [toItem({ name: 'Notizen.txt', dir: false, size: 1, mtime: '2026-11-08T10:00:00Z', mode: '644' })], etag: 'x' }));
  vi.spyOn(api, 'fsTree').mockResolvedValue({ path: '/', items: [] });
  setup();
  await useListing().load('/home/jdp');
});
afterEach(() => {
  Object.assign(host, { desktop: false, os: '' });
  vi.restoreAllMocks();
});

describe('Neue Datei in the editor', () => {
  const verb = () => winStack.at(-1)!.foot.find((f) => f.primary)!;
  const typed = (name: string) => { (winStack.at(-1)!.props!.st as { name: string }).name = name; };

  it('asks for the name in a house window with the part before the extension selected', () => {
    run('newFile');
    expect(winStack[0]).toMatchObject({ house: 'name', props: { head: 'Neue Datei', stem: true, st: { name: 'Neue Datei.txt' } } });
    expect(winStack[0]!.foot.map((f) => f.label)).toEqual(['Abbrechen', 'Anlegen']);
  });

  it('holds Anlegen back while the name is taken and says why', () => {
    run('newFile');
    typed('Notizen.txt');
    expect(verb().disabled).toBe(true);
    expect(winStack[0]!.props).toMatchObject({ st: { taken: true, why: 'Diesen Namen gibt es hier schon' } });
    typed('Notizen 2.txt');
    expect(verb().disabled).toBe(false);
  });

  it('asks for administrator rights where the system wants them', async () => {
    Object.assign(host, { desktop: true, os: 'windows' });
    const made = vi.spyOn(ops, 'touch').mockRejectedValue(new ApiError(403, { type: 'about:blank', title: 'Forbidden', status: 403, code: 'denied' }));
    run('newFile');
    typed('Notizen 2.txt');
    verb().run!(document.body);
    winStack[0]!.close();
    await vi.waitFor(() => expect(winStack).toHaveLength(1));
    expect(winStack[0]!.foot.at(-1)).toMatchObject({ g: 'IconShieldOn' });
    winStack[0]!.close();
    await Promise.resolve();
    expect(made).toHaveBeenCalledTimes(1);
  });
});
