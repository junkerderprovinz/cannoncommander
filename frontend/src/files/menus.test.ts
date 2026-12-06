import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/api/client';
import { menu } from '@/core/menu';
import { usePanels } from '@/stores/panels';
import type { Entry } from './entries';
import { useListing } from '@/stores/listing';
import { endDriveName, namingDrive } from './driveNames';
import { addListMenuItems, folderItems, listMenu, rowMenu } from './menus';

vi.mock('@/core/menu', () => ({ menu: vi.fn() }));

beforeEach(() => {
  setActivePinia(createPinia());
  vi.spyOn(api, 'fsList').mockImplementation(async (path) => ({ path, items: [], etag: path }));
  vi.spyOn(api, 'fsTree').mockResolvedValue({ path: '/', items: [] });
});

describe('list menu', () => {
  it('puts the rows a feature adds after the ones that make something new', () => {
    const asked: string[] = [];
    addListMenuItems((path) => {
      asked.push(path);
      return ['newShortcut'];
    });
    listMenu(10, 20);
    const items = vi.mocked(menu).mock.calls[0]![2] as string[];
    expect(items.slice(0, 6)).toEqual(['newFolder', 'newFile', 'upload', 'clipPaste', 'newShortcut', '-']);
    expect(asked).toHaveLength(1);
  });
});

describe('row menu', () => {
  it('puts Entpacken right below Verpacken for an archive', () => {
    vi.spyOn(usePanels(), 'sel').mockReturnValue([{ name: 'fotos.zip', kind: 'arch', archive: true } as Entry]);
    rowMenu(10, 20);
    const items = vi.mocked(menu).mock.calls.at(-1)![2] as string[];
    const at = items.indexOf('pack');
    expect(items.slice(at, at + 3)).toEqual(['pack', 'unpack', 'testArchive']);
  });

  it('keeps Pfad kopieren with the clipboard rows and the links with the rows that make something', () => {
    vi.spyOn(usePanels(), 'sel').mockReturnValue([{ name: 'brief.txt', kind: 'text' } as Entry]);
    rowMenu(10, 20);
    const items = vi.mocked(menu).mock.calls.at(-1)![2] as string[];
    expect(items.slice(0, items.indexOf('share'))).toEqual(expect.arrayContaining(['clipCut', 'clipCopy', 'rename', 'copyPath']));
    const at = items.indexOf('symlink');
    expect(items.slice(at, at + 4)).toEqual(['symlink', 'hardlink', 'createShortcut', '-']);
  });

  it("puts a folder's internal link beside Pfad kopieren", () => {
    vi.spyOn(usePanels(), 'sel').mockReturnValue([{ name: 'Fotos', dir: true } as Entry]);
    rowMenu(10, 20);
    const items = vi.mocked(menu).mock.calls.at(-1)![2] as (string | { id?: string })[];
    const ids = items.map((it) => (typeof it === 'string' ? it : it.id));
    expect(ids.slice(0, ids.indexOf('-'))).not.toContain('folderLink');
    expect(ids[ids.indexOf('copyPath') + 1]).toBe('folderLink');
  });

  it('leaves Entpacken out for a file that is no archive', () => {
    vi.spyOn(usePanels(), 'sel').mockReturnValue([{ name: 'brief.txt', kind: 'text' } as Entry]);
    rowMenu(10, 20);
    const items = vi.mocked(menu).mock.calls.at(-1)![2] as string[];
    expect(items).toContain('pack');
    expect(items).not.toContain('unpack');
  });
});

describe('folder menu', () => {
  it('offers to rename a drive where its name can be typed, and leaves a plain folder without it', () => {
    useListing().trees.set('/', [{ name: 'D', path: '/D', hasDirs: true, kind: 'fixed', label: 'Daten (D:)' }, { name: 'net', path: '/net', hasDirs: true }]);
    folderItems('/D', 'tree').find((k) => k.id === 'driveRename')!.run!();
    expect(namingDrive('/D', 'tree')).toBe(true);
    expect(folderItems('/D').map((k) => k.id)).not.toContain('driveRename');
    expect(folderItems('/net', 'tree').map((k) => k.id)).not.toContain('driveRename');
    endDriveName();
  });
});
