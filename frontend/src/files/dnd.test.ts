import { createPinia, setActivePinia } from 'pinia';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item } from '@/api/client';
import { tools } from '@/api/tools';
import { action } from '@/core/actions';
import { host } from '@/core/host';
import { addMessages } from '@/i18n';
import de from '@/features/transfer/de.json';
import en from '@/features/transfer/en.json';
import { useListing } from '@/stores/listing';
import { type Transfer, usePanels } from '@/stores/panels';
import { useUser } from '@/stores/user';
import { dragOp, installDragDrop } from './dnd';

addMessages('transfer', { de, en });

const HERE = '/home/jdp';
const item = (name: string, dir = false): Item => ({ name, dir, size: 1, time: 0, mode: '0664', owner: 'jdp', group: 'jdp' });

type Hooks = { handlePlatformFileDrop: (paths: string[], x: number, y: number) => void; invoke?: (m: string) => void };
const hooks = () => (window as unknown as { _wails: Hooks })._wails;

let dropped: unknown[][] = [];
let moved: Transfer[] = [];
let invoked: string[] = [];
let dragged: unknown[] = [];
let uploaded: { files: File[]; path: string }[] = [];

// A panel with a folder row and the list around it, the way the files view lays them out.
function panel() {
  document.body.innerHTML = `<div class="panel" data-panel="0"><div class="list"><div class="row dir" data-idx="0"></div><div class="row" data-idx="1"></div></div></div>`;
  return { list: document.querySelector('.list')!, folder: document.querySelector('.row.dir')!, file: document.querySelector('.row:not(.dir)')! };
}

beforeAll(() => {
  setActivePinia(createPinia());
  usePanels();
  action('dropIn', { label: 'drop', run: (...args: unknown[]) => { dropped.push(args); } });
  action('dragOut', { label: 'drag', run: (paths: unknown) => { dragged.push(paths); } });
  action('uploadFiles', { label: 'upload', run: ((files: File[], path: string) => { uploaded.push({ files, path }); }) as never });
  action('transfer', { label: 'transfer', run: ((job: Transfer) => { moved.push(job); }) as never });
  (window as unknown as { _wails: Partial<Hooks> })._wails = { invoke: (m: string) => invoked.push(m) };
  installDragDrop();
});

beforeEach(() => {
  const F = usePanels();
  F.T().path = HERE;
  useListing().lists.set(HERE, { path: HERE, items: [item('Bilder', true), item('notes.txt')] });
  useListing().lists.set(HERE + '/Bilder', { path: HERE + '/Bilder', items: [] });
  Object.assign(host, { desktop: true, os: 'linux' });
  dropped = [];
  moved = [];
  dragged = [];
  uploaded = [];
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 304 })));
});

describe('the window of the desktop app', () => {
  it('hears that the page takes its drops', () => {
    expect(invoked).toEqual(['wails:runtime:ready']);
  });

  it('drops files from another program into the folder under the pointer', () => {
    const { folder, file } = panel();
    document.elementFromPoint = () => folder;
    hooks().handlePlatformFileDrop(['/tmp/a.txt'], 10, 10);
    document.elementFromPoint = () => file;
    hooks().handlePlatformFileDrop(['/tmp/b.txt'], 10, 30);
    expect(dropped).toEqual([[['/tmp/a.txt'], HERE + '/Bilder', 'auto'], [['/tmp/b.txt'], HERE, 'auto']]);
  });

  it('hands a drag of files on disk to the system drag on Linux', () => {
    const { file } = panel();
    const start = Object.assign(new Event('dragstart', { bubbles: true, cancelable: true }), { dataTransfer: { setData: () => {}, effectAllowed: '' } });
    file.dispatchEvent(start);
    expect(start.defaultPrevented).toBe(true);
    expect(dragged).toEqual([[HERE + '/notes.txt']]);
  });

  it('takes the drop of a drag of its own on Linux as a drag inside the panels', async () => {
    const { folder, file } = panel();
    file.dispatchEvent(Object.assign(new Event('dragstart', { bubbles: true }), { dataTransfer: { setData: () => {}, effectAllowed: '' } }));
    document.elementFromPoint = () => folder;
    hooks().handlePlatformFileDrop([HERE + '/notes.txt'], 10, 10);
    await new Promise((r) => setTimeout(r, 0));
    expect(dropped).toEqual([]);
    expect(moved.map((j) => [j.kind, j.dest, j.items.map((k) => k.name)])).toEqual([['copy', HERE + '/Bilder', ['notes.txt']]]);
  });

  it('copies from where the drag started after holding still opened the target', async () => {
    const { file } = panel();
    const go = document.createElement('div');
    go.dataset.go = HERE + '/Bilder';
    document.body.append(go);
    file.dispatchEvent(Object.assign(new Event('dragstart', { bubbles: true }), { dataTransfer: { setData: () => {}, effectAllowed: '' } }));
    usePanels().T().path = HERE + '/Bilder';
    go.dispatchEvent(Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: { files: [], types: [] } }));
    await new Promise((r) => setTimeout(r, 0));
    expect(moved.map((j) => [j.from, j.dest, j.items.map((k) => k.name)])).toEqual([[HERE, HERE + '/Bilder', ['notes.txt']]]);
  });

  it('drops onto a drive in This PC like onto any folder', () => {
    usePanels().T().path = '/';
    useListing().lists.set('/', { path: '/', items: [item('C', true), item('net', true)] });
    document.body.innerHTML = `<div class="panel" data-panel="0"><div class="list"><div class="row dir dcard" data-idx="0"></div><div class="row dir dcard" data-idx="1"></div></div></div>`;
    document.elementFromPoint = () => document.querySelector('.dcard');
    hooks().handlePlatformFileDrop(['C:\\Temp\\a.txt'], 10, 10);
    expect(dropped).toEqual([[['C:\\Temp\\a.txt'], '/C', 'auto']]);
  });
});

const keys = (k: Partial<Record<'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey', boolean>> = {}) => ({ ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...k });

describe('the keys held during a drag', () => {
  it('copy without a key, copy with Ctrl, move with Shift and link with Alt or Ctrl and Shift', () => {
    expect([keys(), keys({ ctrlKey: true }), keys({ shiftKey: true }), keys({ altKey: true }), keys({ ctrlKey: true, shiftKey: true })].map((k) => dragOp(k, false, true)))
      .toEqual(['copy', 'copy', 'move', 'link', 'link']);
  });

  it('copy with Option, move with Command and link with both on a Mac', () => {
    expect([keys({ altKey: true }), keys({ metaKey: true }), keys({ altKey: true, metaKey: true }), keys({ shiftKey: true })].map((k) => dragOp(k, true, true)))
      .toEqual(['copy', 'move', 'link', 'move']);
  });

  it('copy instead of linking where a link cannot go', () => {
    expect(dragOp(keys({ altKey: true }), false, false)).toBe('copy');
  });
});

describe('a link dragged from a web page', () => {
  const ev = (type: string, data: Record<string, string>) => Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
    dataTransfer: { types: Object.keys(data), files: [], dropEffect: '', getData: (k: string) => data[k] ?? '' }, clientX: 40, clientY: 40,
  });
  const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };
  beforeEach(() => Object.assign(host, { desktop: false, os: 'windows' }));

  it('becomes an internet shortcut named after the link in the folder it lands on', async () => {
    const { folder } = panel();
    const data = { 'text/uri-list': 'https://youtu.be/dQw4w9WgXcQ', 'text/x-moz-url': 'https://youtu.be/dQw4w9WgXcQ\nSonnenaufgang: über dem Tal?' };
    const over = ev('dragover', data);
    folder.dispatchEvent(over);
    expect([over.defaultPrevented, over.dataTransfer.dropEffect]).toEqual([true, 'copy']);
    folder.dispatchEvent(ev('drop', data));
    await settle();
    expect(uploaded.map((u) => [u.path, u.files.map((f) => f.name)])).toEqual([[HERE + '/Bilder', ['Sonnenaufgang über dem Tal.url']]]);
    expect(await uploaded[0]!.files[0]!.text()).toBe('[InternetShortcut]\r\nURL=https://youtu.be/dQw4w9WgXcQ\r\n');
  });

  it('takes the title of the page when the link brings no text of its own', async () => {
    const { list } = panel();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ url: 'https://wetter.example/', title: 'Das Wetter' })));
    list.dispatchEvent(ev('drop', { 'text/uri-list': '# from the page\r\nhttps://wetter.example/' }));
    await settle();
    expect(uploaded.map((u) => [u.path, u.files.map((f) => f.name)])).toEqual([[HERE, ['Das Wetter.url']]]);
  });

  it('leaves text that is no web address alone', async () => {
    const { list } = panel();
    const drop = ev('drop', { 'text/plain': 'javascript:alert(1)' });
    list.dispatchEvent(drop);
    await settle();
    expect([drop.defaultPrevented, uploaded]).toEqual([false, []]);
  });
});

describe('a drag inside the browser', () => {
  const ev = (type: string, k: Partial<Record<'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey', boolean>> = {}) =>
    Object.assign(new Event(type, { bubbles: true, cancelable: true }), { dataTransfer: { setData: () => {}, effectAllowed: '', dropEffect: '', types: [], files: [] }, clientX: 40, clientY: 40, ...keys(k) });
  const badge = () => document.querySelector('.drag-op')?.textContent?.trim();
  beforeEach(() => Object.assign(host, { desktop: false, os: 'linux' }));

  it('shows what a drop would do and follows the keys while the drag goes on', () => {
    const { folder, file } = panel();
    file.dispatchEvent(ev('dragstart'));
    const plain = ev('dragover');
    folder.dispatchEvent(plain);
    expect([plain.dataTransfer.dropEffect, badge()]).toEqual(['copy', 'Kopieren']);
    const shifted = ev('dragover', { shiftKey: true });
    folder.dispatchEvent(shifted);
    expect([shifted.dataTransfer.dropEffect, badge()]).toEqual(['move', 'Verschieben']);
    const ctrl = ev('dragover', { ctrlKey: true });
    folder.dispatchEvent(ctrl);
    expect([ctrl.dataTransfer.dropEffect, badge()]).toEqual(['copy', 'Kopieren']);
    file.dispatchEvent(ev('dragend'));
    expect(badge()).toBeUndefined();
  });

  it('does what the keys say at the moment of the drop', async () => {
    const { folder, file } = panel();
    file.dispatchEvent(ev('dragstart'));
    folder.dispatchEvent(ev('dragover'));
    folder.dispatchEvent(ev('drop', { shiftKey: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(moved.map((j) => [j.kind, j.dest])).toEqual([['move', HERE + '/Bilder']]);
    expect(badge()).toBeUndefined();
  });

  it('highlights a folder under the drag without going into it', async () => {
    vi.useFakeTimers();
    try {
      const { folder, file } = panel();
      file.dispatchEvent(ev('dragstart'));
      folder.dispatchEvent(ev('dragover'));
      await vi.advanceTimersByTimeAsync(3000);
      expect(usePanels().T().path).toBe(HERE);
      expect(folder.classList.contains('drop')).toBe(true);
      file.dispatchEvent(ev('dragend'));
    } finally {
      vi.useRealTimers();
    }
  });

  it('links with Alt', async () => {
    const linked = vi.spyOn(tools, 'symlink').mockResolvedValue({ path: HERE + '/Bilder/notes.txt' });
    const { folder, file } = panel();
    file.dispatchEvent(ev('dragstart'));
    const over = ev('dragover', { altKey: true });
    folder.dispatchEvent(over);
    expect([over.dataTransfer.dropEffect, badge()]).toEqual(['link', 'Verknüpfen']);
    folder.dispatchEvent(ev('drop', { altKey: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(linked).toHaveBeenCalledWith(HERE + '/notes.txt', HERE + '/Bilder/notes.txt');
    expect(moved).toEqual([]);
  });
});

describe('the shortcuts card', () => {
  const ev = (type: string, y = 40) =>
    Object.assign(new Event(type, { bubbles: true, cancelable: true }), { dataTransfer: { setData: () => {}, effectAllowed: '', dropEffect: '', types: [], files: [] }, clientX: 40, clientY: y, ...keys() });
  const badge = () => document.querySelector('.drag-op')?.textContent?.trim();
  const shortcut = (path: string) => ({ name: path.split('/').pop()!, path, g: 'IconFolder' });

  // The card the sidebar draws: a row per shortcut, 40 pixels high and stacked, and the trash below them.
  function card() {
    const { folder, file } = panel();
    document.body.insertAdjacentHTML('beforeend', `<div class="side-card side-pins"><div id="shortcuts">
      <div class="bm-row"><button data-go="/home/jdp/Musik" data-bm="0"></button></div>
      <div class="bm-row"><button data-go="/home/jdp/Texte" data-bm="1"></button></div>
      <div class="trash-row"><button data-run="openTrash"></button></div></div></div>`);
    const rows = [...document.querySelectorAll<HTMLElement>('.bm-row')];
    rows.forEach((r, i) => { r.getBoundingClientRect = () => ({ top: i * 40, bottom: i * 40 + 40, height: 40, left: 0, right: 200, width: 200, x: 0, y: i * 40, toJSON: () => ({}) }); });
    return { folder, file, pins: document.querySelector('.side-pins')!, rows, trash: document.querySelector('[data-run="openTrash"]')! };
  }

  beforeEach(() => {
    Object.assign(host, { desktop: false, os: 'linux' });
    useUser().bookmarks = [shortcut('/home/jdp/Musik'), shortcut('/home/jdp/Texte')];
  });

  it('takes the folders dropped on it as shortcuts and copies nothing', async () => {
    const { folder, trash, pins } = card();
    folder.dispatchEvent(ev('dragstart'));
    const over = ev('dragover', 100);
    trash.dispatchEvent(over);
    expect([over.dataTransfer.dropEffect, badge(), pins.classList.contains('dragover')]).toEqual(['link', 'Als Verknüpfung anlegen', true]);
    trash.dispatchEvent(ev('drop', 100));
    await new Promise((r) => setTimeout(r, 0));
    expect(useUser().bookmarks.map((b) => b.path)).toEqual(['/home/jdp/Musik', '/home/jdp/Texte', HERE + '/Bilder']);
    expect(moved).toEqual([]);
    expect(pins.classList.contains('dragover')).toBe(false);
  });

  it('puts a folder dropped on the edge between two shortcuts in between them', () => {
    const { folder, rows } = card();
    folder.dispatchEvent(ev('dragstart'));
    rows[1]!.firstElementChild!.dispatchEvent(ev('dragover', 42));
    expect(rows[1]!.classList.contains('pin-before')).toBe(true);
    rows[1]!.firstElementChild!.dispatchEvent(ev('drop', 42));
    expect(useUser().bookmarks.map((b) => b.path)).toEqual(['/home/jdp/Musik', HERE + '/Bilder', '/home/jdp/Texte']);
    expect(document.querySelector('.pin-before')).toBeNull();
  });

  it('still copies into the folder of a shortcut dropped right onto it', async () => {
    useListing().lists.set('/home/jdp/Musik', { path: '/home/jdp/Musik', items: [] });
    const { folder, rows } = card();
    folder.dispatchEvent(ev('dragstart'));
    rows[0]!.firstElementChild!.dispatchEvent(ev('dragover', 20));
    expect(badge()).toBe('Kopieren');
    rows[0]!.firstElementChild!.dispatchEvent(ev('drop', 20));
    await new Promise((r) => setTimeout(r, 0));
    expect(moved.map((j) => [j.kind, j.dest])).toEqual([['copy', '/home/jdp/Musik']]);
    expect(useUser().bookmarks).toHaveLength(2);
  });

  it('shifts the other shortcuts aside while one is dragged past them', () => {
    const { rows } = card();
    rows[0]!.firstElementChild!.dispatchEvent(ev('dragstart', 20));
    const over = ev('dragover', 70);
    rows[1]!.firstElementChild!.dispatchEvent(over);
    expect([over.defaultPrevented, over.dataTransfer.dropEffect]).toEqual([true, 'move']);
    expect(useUser().bookmarks.map((b) => b.path)).toEqual(['/home/jdp/Texte', '/home/jdp/Musik']);
    expect(document.querySelector('.pin-before, .pin-after')).toBeNull();
    rows[1]!.firstElementChild!.dispatchEvent(ev('dragend', 70));
    expect(useUser().bookmarks.map((b) => b.path)).toEqual(['/home/jdp/Texte', '/home/jdp/Musik']);
  });

  it('shifts a shortcut dragged upwards above the one it passes', () => {
    const { rows } = card();
    rows[1]!.firstElementChild!.dispatchEvent(ev('dragstart', 60));
    rows[0]!.firstElementChild!.dispatchEvent(ev('dragover', 10));
    expect(useUser().bookmarks.map((b) => b.path)).toEqual(['/home/jdp/Texte', '/home/jdp/Musik']);
  });

  it('waits for the middle of the next shortcut before shifting it', () => {
    const { rows } = card();
    rows[0]!.firstElementChild!.dispatchEvent(ev('dragstart', 20));
    rows[1]!.firstElementChild!.dispatchEvent(ev('dragover', 50));
    expect(useUser().bookmarks.map((b) => b.path)).toEqual(['/home/jdp/Musik', '/home/jdp/Texte']);
  });

  it('puts the shortcuts back as soon as the drag leaves the card', () => {
    const { folder, rows } = card();
    rows[0]!.firstElementChild!.dispatchEvent(ev('dragstart', 20));
    rows[1]!.firstElementChild!.dispatchEvent(ev('dragover', 70));
    folder.dispatchEvent(ev('dragover', 70));
    expect(useUser().bookmarks.map((b) => b.path)).toEqual(['/home/jdp/Musik', '/home/jdp/Texte']);
    folder.dispatchEvent(ev('dragend', 70));
    expect(useUser().bookmarks.map((b) => b.path)).toEqual(['/home/jdp/Musik', '/home/jdp/Texte']);
  });

  it('copies nothing when a shortcut is dragged onto a folder', () => {
    const { folder, rows } = card();
    rows[0]!.firstElementChild!.dispatchEvent(ev('dragstart', 20));
    const over = ev('dragover', 20);
    folder.dispatchEvent(over);
    expect([over.defaultPrevented, folder.classList.contains('drop')]).toEqual([false, false]);
    folder.dispatchEvent(ev('drop', 20));
    folder.dispatchEvent(ev('dragend', 20));
    expect(moved).toEqual([]);
    expect(useUser().bookmarks.map((b) => b.path)).toEqual(['/home/jdp/Musik', '/home/jdp/Texte']);
  });

  it('turns files away', () => {
    const { file, trash, pins } = card();
    file.dispatchEvent(ev('dragstart'));
    const over = ev('dragover', 100);
    trash.dispatchEvent(over);
    expect([over.defaultPrevented, pins.classList.contains('dragover')]).toEqual([false, false]);
    trash.dispatchEvent(ev('drop', 100));
    expect(useUser().bookmarks).toHaveLength(2);
    expect(moved).toEqual([]);
  });

  it('takes a folder the window of the desktop app drops on Linux as a shortcut', async () => {
    Object.assign(host, { desktop: true, os: 'linux' });
    const { folder, trash } = card();
    folder.dispatchEvent(Object.assign(new Event('dragstart', { bubbles: true, cancelable: true }), { dataTransfer: { setData: () => {}, effectAllowed: '' } }));
    document.elementFromPoint = () => trash;
    hooks().handlePlatformFileDrop([HERE + '/Bilder'], 40, 100);
    await new Promise((r) => setTimeout(r, 0));
    expect(useUser().bookmarks.map((b) => b.path)).toEqual(['/home/jdp/Musik', '/home/jdp/Texte', HERE + '/Bilder']);
    expect([moved, dropped]).toEqual([[], []]);
  });
});
