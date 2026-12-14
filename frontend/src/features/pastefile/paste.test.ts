import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, toItem } from '@/api/client';
import { winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import { useListing } from '@/stores/listing';
import de from './de.json';
import en from './en.json';
import { pasteWindow } from './index';

const { added } = vi.hoisted(() => ({ added: [] as File[][] }));
vi.mock('@/features/upload/queue', () => ({ addFiles: async (files: File[]) => { added.push(files); } }));
addMessages('pastefile', { de, en });

const top = () => winStack.at(-1)!;
const typed = (name: string) => { (top().props!.st as { name: string }).name = name; };
const verb = () => top().foot.find((f) => f.primary)!;

beforeEach(async () => {
  setActivePinia(createPinia());
  winStack.splice(0);
  added.length = 0;
  vi.spyOn(api, 'fsList').mockImplementation(async (path) => ({ path, items: [toItem({ name: 'Notiz.txt', dir: false, size: 1, mtime: '2026-11-08T10:00:00Z', mode: '644' })], etag: 'x' }));
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:bild', revokeObjectURL: vi.fn() }));
  await useListing().load('/home/jdp');
});
afterEach(() => vi.restoreAllMocks());

describe('a picture or a text from the clipboard', () => {
  it('asks for the name of the text in a house window, with a free name to start', () => {
    pasteWindow('/home/jdp', undefined, 'Hallo');
    expect(top()).toMatchObject({ house: 'name', props: { head: 'Der Text aus der Ablage wird eine Datei', sub: 'Sie kommt nach /home/jdp.', stem: true, st: { name: 'Notiz (1).txt' } } });
  });

  it('shows the picture itself above the name', () => {
    pasteWindow('/home/jdp', new File(['x'], 'image.png', { type: 'image/png' }));
    expect(top().props!.head).toBe('Das Bild aus der Ablage wird eine Datei');
    expect((top().props!.art as (taken: boolean) => string)(false)).toContain('src="blob:bild"');
  });

  it('holds a taken name back and saves the text under a free one', () => {
    pasteWindow('/home/jdp', undefined, 'Hallo');
    typed('Notiz.txt');
    expect(verb().disabled).toBe(true);
    typed('Gruß.txt');
    verb().run!(document.body);
    expect(added[0]!.map((f) => f.name)).toEqual(['Gruß.txt']);
  });
});
