import { beforeEach, describe, expect, it } from 'vitest';
import { host } from '@/core/host';
import { prefs } from '@/core/prefs';
import { customised, groups, move, reorder, resetMenu, rowOf, setWhen, shape, whenOf } from './custom';

beforeEach(() => {
  delete prefs.menuHidden;
  delete prefs.menuWhen;
  delete prefs.menuOrder;
  host.desktop = false;
});

describe('shape', () => {
  it('keeps the rarer rows for Shift in a menu nobody changed', () => {
    const items = ['view', 'edit', '-', 'clipCut', 'clipCopy', 'copy', 'move', 'rename', '-', 'delete'];
    expect(shape('row', items)).toEqual(['view', 'edit', '-', 'clipCut', 'clipCopy', 'rename', '-', 'delete']);
    expect(shape('row', items, true)).toEqual(items);
  });

  it('puts the rows of a group into the order of the menu', () => {
    expect(shape('row', ['launch', 'view', 'openWith', 'edit'])).toEqual(['view', 'edit', 'openWith', 'launch']);
    expect(shape('list', ['newFolder', 'upload', 'newMenu'])).toEqual(['newMenu', 'newFolder', 'upload']);
  });

  it('drops hidden rows and the separators they leave behind', () => {
    const hidden = (id: string) => ['copy', 'move', 'delete'].includes(id);
    expect(shape('row', ['-', 'view', '-', 'copy', 'move', '-', '-', 'props', '-', 'delete'], false, hidden, [])).toEqual(['view', '-', 'props']);
  });

  it('moves rows within their group and keeps rows without an id where they are', () => {
    const plain = { label: 'Colour' };
    expect(shape('row', ['copy', plain, 'move', 'rename', '-', 'delete'], false, () => false, ['rename', 'copy'])).toEqual(['rename', plain, 'move', 'copy', '-', 'delete']);
  });

  it('hides a feature row by its id but never a row without one', () => {
    const openWith = { id: 'openWith', label: 'Open with' }, other = { label: 'Other' };
    expect(shape('row', ['view', openWith, other], false, (id) => id === 'openWith' || id === '', [])).toEqual(['view', other]);
  });
});

describe('when a row shows', () => {
  it('starts from the short menu with the rarer rows on Shift', () => {
    expect(whenOf('row', 'clipCut')).toBe('always');
    expect(whenOf('row', 'copyPath')).toBe('always');
    expect(whenOf('row', 'createShortcut')).toBe('always');
    expect(whenOf('row', 'checksum')).toBe('shift');
    expect(whenOf('list', 'terminal')).toBe('shift');
    expect(whenOf('list', 'props')).toBe('always');
  });

  it('keeps every choice apart for each menu', () => {
    setWhen('row', 'props', 'never');
    setWhen('row', 'delete', 'shift');
    setWhen('row', 'checksum', 'always');
    expect([whenOf('row', 'props'), whenOf('row', 'delete'), whenOf('row', 'checksum')]).toEqual(['never', 'shift', 'always']);
    expect(whenOf('list', 'props')).toBe('always');
    expect(shape('row', ['checksum', '-', 'props', '-', 'delete'])).toEqual(['checksum']);
    expect(shape('row', ['checksum', '-', 'props', '-', 'delete'], true)).toEqual(['checksum', '-', 'delete']);
  });

  it('counts a row set back to its usual state as unchanged', () => {
    setWhen('row', 'copy', 'never');
    setWhen('row', 'copy', 'shift');
    expect(customised('row')).toBe(false);
  });

  it('keeps a row hidden in an earlier version out of both menus', () => {
    prefs.menuHidden = ['row:delete', 'row:copy'];
    expect(whenOf('row', 'delete')).toBe('never');
    expect(whenOf('row', 'copy')).toBe('never');
    expect(shape('row', ['copy', '-', 'delete'], true)).toEqual([]);
    expect(customised('row')).toBe(true);
  });
});

describe('moving and resetting', () => {
  it('moves a row only within its group', () => {
    move('row', 'clipCopy', -1);
    expect(groups('row')[1]!.slice(0, 2)).toEqual(['clipCopy', 'clipCut']);
    expect(shape('row', ['clipCut', 'clipCopy', '-', 'share'])).toEqual(['clipCopy', 'clipCut', '-', 'share']);
    move('row', 'folderLink', 1);
    expect(groups('row')[1]!.at(-1)).toBe('folderLink');
  });

  it('brings back the usual split for one menu and leaves the other', () => {
    setWhen('row', 'delete', 'never');
    setWhen('row', 'checksum', 'always');
    setWhen('list', 'refresh', 'shift');
    move('row', 'clipCopy', -1);
    resetMenu('row');
    expect(customised('row')).toBe(false);
    expect([whenOf('row', 'delete'), whenOf('row', 'checksum')]).toEqual(['always', 'shift']);
    expect(whenOf('list', 'refresh')).toBe('shift');
  });
});

it('fills slots in the order given', () => {
  expect(reorder(['a', 'b', 'c', 'd'], ['d', 'b'], (x) => x)).toEqual(['a', 'd', 'c', 'b']);
});

it('offers the desktop rows only in the desktop app', () => {
  expect(rowOf('runAs')).toBeNull();
  expect(rowOf('folderOpen')?.g).toBe('IconFolderOpen');
  host.desktop = true;
  expect(rowOf('runAs')?.g).toBe('IconShieldOn');
});
