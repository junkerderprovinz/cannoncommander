import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, toItem } from '@/api/client';
import { run } from '@/core/actions';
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
afterEach(() => vi.restoreAllMocks());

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
    expect(winStack[0]!.props).toMatchObject({ takenText: 'Diesen Namen gibt es hier schon', st: { taken: true } });
    typed('Notizen 2.txt');
    expect(verb().disabled).toBe(false);
  });
});
