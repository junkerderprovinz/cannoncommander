import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/api/client';
import { menu, type MenuItem } from '@/core/menu';
import { prefs } from '@/core/prefs';
import { t } from '@/i18n';
import { usePanels } from '@/stores/panels';
import type { Entry } from './entries';
import { useListing } from '@/stores/listing';
import { endDriveName, namingDrive } from './driveNames';
import { Columns, DEFAULT_COLUMNS } from './columns';
import { addListMenuItems, columnMenu, folderItems, listMenu, rowMenu } from './menus';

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

describe('column menu', () => {
  const entry = (label: string) => {
    columnMenu(10, 20);
    return (vi.mocked(menu).mock.calls.at(-1)![2] as MenuItem[]).find((it) => it.label === label)!;
  };

  it("makes the columns of the active panel's folder those of every folder", () => {
    const F = usePanels();
    F.T().path = '/mnt/user/musik';
    Columns.put('/mnt/user/musik', { columns: ['track', 'name'] });
    entry(t('ctx.applyColumnsToAll')).run!();
    expect(prefs.columns).toEqual(['track', 'name']);
    expect(prefs.folderColumns).toEqual({});
    Columns.reset();
  });

  it("gives the columns of the active panel's folder to all its subfolders", () => {
    const F = usePanels();
    F.T().path = '/mnt/user/musik';
    Columns.put('/mnt/user/musik/Album', { columns: ['name', 'size'] });
    Columns.put('/mnt/user/musik', { columns: ['track', 'name'] });
    entry(t('ctx.applyColumnsToTree')).run!();
    expect(Columns.shown('/mnt/user/musik/Album')).toEqual(['track', 'name']);
    Columns.reset();
  });

  it('gives the folder back the columns of the folder above, and offers that only to a folder with its own', () => {
    const F = usePanels();
    F.T().path = '/mnt/user/musik';
    expect(entry(t('ctx.resetFolderColumns')).disabled).toBe(true);
    Columns.put('/mnt/user/musik', { columns: ['track', 'name'] });
    const reset = entry(t('ctx.resetFolderColumns'));
    expect(reset.disabled).toBe(false);
    reset.run!();
    expect(Columns.shown('/mnt/user/musik')).toEqual(DEFAULT_COLUMNS);
    Columns.reset();
  });
});
