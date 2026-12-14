import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, toItem } from '@/api/client';
import { tools } from '@/api/tools';
import { run } from '@/core/actions';
import { prefs } from '@/core/prefs';
import { winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import { useListing } from '@/stores/listing';
import { usePanels } from '@/stores/panels';
import de from './de.json';
import en from './en.json';
import setup from './index';

addMessages('props', { de, en });

const file = (name: string, dir = false) => toItem({ name, dir, size: 1, mtime: '2026-11-08T10:00:00Z', mode: '644' });
const top = () => winStack.at(-1)!;
const typed = (name: string) => { (top().props!.st as { name: string }).name = name; };
const verb = () => top().foot.find((f) => f.primary)!;

beforeEach(async () => {
  setActivePinia(createPinia());
  prefs.dual = false;
  history.replaceState(null, '', '/#/home/jdp');
  winStack.splice(0);
  vi.spyOn(api, 'fsList').mockImplementation(async (path) => ({ path, items: [file('Urlaub', true), file('Notizen.txt')], etag: 'x' }));
  vi.spyOn(api, 'fsTree').mockResolvedValue({ path: '/', items: [] });
  setup();
  await useListing().load('/home/jdp');
  const F = usePanels();
  F.T().cursor = F.entries().findIndex((k) => k.name === 'Urlaub');
});
afterEach(() => {
  prefs.dual = true;
  vi.restoreAllMocks();
});

describe('Symbolische Verknüpfung', () => {
  it('asks only for the name of a link to what is picked, beside it', () => {
    run('symlink');
    expect(top()).toMatchObject({ house: 'name', props: { head: 'Wie soll die Verknüpfung heißen?', st: { name: 'Urlaub' } } });
    expect(top().props!.sub).toBe('Sie zeigt auf /home/jdp/Urlaub und kommt nach /home/jdp.');
  });

  it('holds the link back while its name is taken there', () => {
    run('symlink');
    expect(verb().disabled).toBe(true);
    expect(top().props!.st).toMatchObject({ taken: true, why: 'Den Namen gibt es dort schon' });
    typed('Urlaub 2026');
    expect(verb().disabled).toBe(false);
  });

  it('links the picked entry under the typed name', () => {
    const linked = vi.spyOn(tools, 'symlink').mockResolvedValue({ path: '/home/jdp/Urlaub 2026' });
    run('symlink');
    typed('Urlaub 2026');
    verb().run!(document.body);
    expect(linked).toHaveBeenCalledWith('/home/jdp/Urlaub', '/home/jdp/Urlaub 2026');
  });

  it('puts the link into the other panel when both are open', () => {
    prefs.dual = true;
    usePanels().T(1).path = '/mnt/user/fotos';
    run('symlink');
    expect(top().props!.sub).toBe('Sie zeigt auf /home/jdp/Urlaub und kommt nach /mnt/user/fotos.');
    expect(verb().disabled).toBe(false);
  });
});
