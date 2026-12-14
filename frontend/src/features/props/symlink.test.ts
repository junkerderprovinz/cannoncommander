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
const sub = () => (top().props!.sub as () => string)();
const link = () => (top().props!.extra as { st: { target: string; where: string; more: boolean } }).st;
const tick = () => new Promise((r) => setTimeout(r, 0));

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
  it('asks for the name of a link to what is picked, beside it', () => {
    run('symlink');
    expect(top()).toMatchObject({ house: 'name', props: { head: 'Wie soll die Verknüpfung heißen?', st: { name: 'Urlaub' } } });
    expect(sub()).toBe('Sie zeigt auf /home/jdp/Urlaub und kommt nach /home/jdp.');
  });

  it('holds the link back while its name is taken there', () => {
    run('symlink');
    expect(verb().disabled).toBe(true);
    expect(top().props!.st).toMatchObject({ taken: true, why: 'Den Namen gibt es dort schon' });
    typed('Urlaub 2026');
    expect(verb().disabled).toBe(false);
  });

  it('links the picked entry under the typed name', async () => {
    const linked = vi.spyOn(tools, 'symlink').mockResolvedValue({ path: '/home/jdp/Urlaub 2026' });
    run('symlink');
    await tick();
    typed('Urlaub 2026');
    verb().run!(document.body);
    expect(linked).toHaveBeenCalledWith('/home/jdp/Urlaub', '/home/jdp/Urlaub 2026');
  });

  it('puts the link into the other panel when both are open', async () => {
    prefs.dual = true;
    usePanels().T(1).path = '/mnt/user/fotos';
    run('symlink');
    await tick();
    typed('Urlaub 2026');
    expect(sub()).toBe('Sie zeigt auf /home/jdp/Urlaub und kommt nach /mnt/user/fotos.');
    expect(verb().disabled).toBe(false);
  });

  it('keeps the target and the folder behind Erweitert, filled in from what is picked', () => {
    run('symlink');
    expect(top().startBody).toBeTruthy();
    expect(link()).toMatchObject({ target: '/home/jdp/Urlaub', where: '/home/jdp', more: false });
  });

  it('links to a typed target in a typed folder', async () => {
    const linked = vi.spyOn(tools, 'symlink').mockResolvedValue({ path: '' });
    run('symlink');
    Object.assign(link(), { target: '/mnt/user/serien', where: '/mnt/user/fotos/' });
    await tick();
    typed('Serien');
    verb().run!(document.body);
    expect(linked).toHaveBeenCalledWith('/mnt/user/serien', '/mnt/user/fotos/Serien');
    expect(sub()).toBe('Sie zeigt auf /mnt/user/serien und kommt nach /mnt/user/fotos.');
  });

  it('holds the link back while its target is not a whole path', async () => {
    run('symlink');
    await tick();
    typed('Urlaub 2026');
    expect(verb().disabled).toBe(false);
    link().target = 'Urlaub';
    expect(verb().disabled).toBe(true);
  });

  it('refuses a link that would point to itself', () => {
    run('symlink');
    link().target = '/home/jdp/Urlaub 2026';
    typed('Urlaub 2026');
    expect(verb().disabled).toBe(true);
    expect(top().props!.st).toMatchObject({ taken: true, why: 'Eine Verknüpfung kann nicht auf sich selbst zeigen' });
  });

  it('holds the link back while its folder is not there', async () => {
    run('symlink');
    vi.mocked(api.fsList).mockRejectedValue(new Error('gone'));
    link().where = '/mnt/user/weg';
    await tick();
    typed('Urlaub 2026');
    expect(verb().disabled).toBe(true);
  });

  it('can be made inside an archive, pointing anywhere outside it', async () => {
    const zip = '/home/jdp/fotos.zip::/';
    usePanels().T().path = zip;
    useListing().lists.set(zip, { path: zip, items: [file('IMG_0001.jpg')] });
    usePanels().T().cursor = 0;
    run('symlink');
    expect(top()).toMatchObject({ house: 'name' });
    expect(link()).toMatchObject({ target: '', where: '/mnt/user' });
  });
});
