import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { action, actions } from '@/core/actions';
import { host } from '@/core/host';
import type { MenuItem } from '@/core/menu';
import { winStack } from '@/core/windows';
import { api, toItem } from '@/api/client';
import { tools } from '@/api/tools';
import { addMessages } from '@/i18n';
import { useListing } from '@/stores/listing';
import de from './de.json';
import en from './en.json';
import { newFrom, newShortcut, registerNewMenu } from './newmenu';

addMessages('filesystem', { de, en });

beforeEach(() => {
  setActivePinia(createPinia());
  for (const id of ['newFolder', 'newFile']) action(id, { label: id, run: () => {} });
});
afterEach(() => {
  Object.assign(host, { desktop: false, os: '' });
  vi.unstubAllGlobals();
});

const subOf = () => ((actions.newMenu as unknown as MenuItem).sub ?? []).map((e) => (typeof e === 'string' ? e : 'label' in e ? (typeof e.label === 'function' ? e.label() : e.label) : e));

describe('Neu', () => {
  it('offers a folder, a shortcut, a text file and the templates of Windows', async () => {
    Object.assign(host, { desktop: true, os: 'windows' });
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ templates: [{ id: 'shellnew:.zip', name: 'ZIP-komprimierter Ordner', ext: '.zip', file: 'ZIP-komprimierter Ordner' }] })));
    await registerNewMenu();
    expect(subOf()).toEqual(['newFolder', 'Verknüpfung', 'newFile', '-', 'ZIP-komprimierter Ordner']);
  });

  it('leaves the shortcut out where Windows is not', async () => {
    Object.assign(host, { desktop: true, os: 'linux' });
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ templates: [] })));
    await registerNewMenu();
    expect(subOf()).toEqual(['newFolder', 'newFile']);
  });
});

describe('a name from the Neu menu', () => {
  const file = (name: string) => toItem({ name, dir: false, size: 1, mtime: '2026-11-08T10:00:00Z', mode: '644' });
  const top = () => winStack.at(-1)!;
  const typed = (name: string) => { (top().props!.st as { name: string }).name = name; };
  const verb = () => top().foot.find((f) => f.primary)!;
  beforeEach(async () => {
    Object.assign(host, { desktop: true, os: 'windows' });
    history.replaceState(null, '', '/#/home/jdp');
    winStack.splice(0);
    vi.spyOn(api, 'fsList').mockImplementation(async (path) => ({ path, items: [file('Brief.docx'), file('Bilder - Verknüpfung.lnk')], etag: 'x' }));
    vi.spyOn(api, 'fsTree').mockResolvedValue({ path: '/', items: [] });
    await useListing().load('/home/jdp');
  });
  afterEach(() => vi.restoreAllMocks());

  it('asks for the name of a file from a template in a house window, with a free name to start', () => {
    newFrom({ id: 'shellnew:.docx', name: 'Word-Dokument', ext: '.docx', file: 'Brief' });
    expect(top()).toMatchObject({ house: 'name', props: { head: 'Neue Datei aus einer Vorlage', stem: true, st: { name: 'Brief (1).docx' } } });
    expect(top().props!.sub).toContain('Word-Dokument');
    typed('Brief.docx');
    expect(verb().disabled).toBe(true);
  });

  const own = () => (top().props!.extra as { own: { name: string | null } }).own;
  const tag = () => (top().props!.tag as (v: string) => string)((top().props!.st as { name: string }).name);

  it('asks where a shortcut leads and names it after its target', () => {
    const made = vi.spyOn(tools, 'shortcut').mockResolvedValue({ path: '' });
    newShortcut();
    expect(top()).toMatchObject({ house: 'name', props: { head: 'Wohin soll die Verknüpfung führen?', label: 'Ziel' } });
    expect(top().props!.below).toBeTruthy();
    typed('C:\\Users\\jdp\\Musik');
    expect(tag()).toBe('Musik - Verknüpfung.lnk');
    verb().run!(document.body);
    expect(made).toHaveBeenCalledWith('/C/Users/jdp/Musik', '/home/jdp/Musik - Verknüpfung.lnk', undefined);
  });

  it('takes the name typed under the target, with the ending added', () => {
    const made = vi.spyOn(tools, 'shortcut').mockResolvedValue({ path: '' });
    newShortcut();
    typed('C:\\Users\\jdp\\Musik');
    own().name = 'Lieder';
    expect(tag()).toBe('Lieder.lnk');
    verb().run!(document.body);
    expect(made).toHaveBeenCalledWith('/C/Users/jdp/Musik', '/home/jdp/Lieder.lnk', undefined);
  });

  it('holds a shortcut back until its target is a whole path', () => {
    newShortcut();
    typed('C');
    expect(verb().disabled).toBe(true);
    expect(top().props!.st).toMatchObject({ taken: true, why: 'Ein Pfad beginnt mit dem Laufwerk, etwa C:\\' });
    typed('C:\\Fotos');
    expect(verb().disabled).toBe(false);
  });

  it('holds a shortcut back while its name is taken, until another name is typed', () => {
    newShortcut();
    typed('C:\\Bilder');
    expect(verb().disabled).toBe(true);
    expect(top().props!.st).toMatchObject({ taken: false, held: true });
    own().name = 'Bilder 2';
    expect(verb().disabled).toBe(false);
  });
});
