import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { toItem } from '@/api/client';
import { prefs } from '@/core/prefs';
import { t } from '@/i18n';
import { shell } from '@/shell/state';
import { createFixture, loadPrototype } from '../../scripts/fixture.js';
import { COL, COLUMN_GROUPS, COLUMNS, Columns, columnLabel, columnsOf, DEFAULT_COLUMNS } from './columns';
import { toEntry } from './entries';
import { join } from './paths';

const P = loadPrototype();
const fx = createFixture();
P.CC.prefs.folderSizes = true;
const protoColumns = Object.values(P.COL);
const GROUP_NAMES = P.run<string[]>('COLUMN_GROUPS');

// Every folder of the made-up tree with its entries, each with the values fs/meta gives for it.
const rows: { path: string; name: string }[] = [];
(function walk(path: string) {
  for (const k of fx.list(path)?.items ?? []) {
    rows.push({ path, name: k.name });
    if (k.dir) walk(join(path, k.name));
  }
})('/');
const metaIds = COLUMNS.filter((c) => c.meta).map((c) => c.id);
const meta = fx.meta({ paths: rows.map((r) => join(r.path, r.name)), columns: metaIds }).items;
const appEntry = (path: string, name: string) => ({ ...toEntry(toItem(fx.list(path)!.items.find((k) => k.name === name)!)), meta: meta[join(path, name)] });
const protoNode = (path: string, name: string) => {
  const k = P.FS.nodeAt(join(path, name))!;
  return { ...k, kind: P.FS.kindOf(k) };
};

describe('columns', () => {
  it('has every column of the prototype, in its group and order', () => {
    expect(COLUMNS.length).toBe(protoColumns.length);
    COLUMN_GROUPS.forEach(([id], i) => {
      const proto = P.run<string[]>(`groupColumns(${JSON.stringify(GROUP_NAMES[i])}).map((c) => c.id)`);
      expect(columnsOf(id).map((c) => c.id), id).toEqual(proto);
    });
  });

  it.each(protoColumns.map((c) => [c.id, c] as const))('lays out %s like the prototype', (id, c) => {
    const mine = COL[id]!;
    expect(columnLabel(id)).toBe(c.label);
    expect({ width: mine.width, min: mine.min, r: !!mine.r, mono: !!mine.mono, fixed: !!mine.fixed, sort: mine.sort, sortable: !!mine.num })
      .toEqual({ width: c.width, min: c.min, r: !!c.r, mono: !!c.mono, fixed: !!c.fixed, sort: c.sort, sortable: !!c.num });
    expect(t(`columnGroups.${mine.group}`)).toBe(c.group);
    expect((mine.also ?? []).map((g) => t(`columnGroups.${g}`))).toEqual(c.also ?? []);
  });

  // The exported tree carries what the prototype showed after all its features; the column functions fill in the rest.
  // The prototype makes up an archive bit for a fifth of the files; Linux has none, so the column leaves it out.
  const proto = (id: string, path: string, name: string) => {
    const node = protoNode(path, name), cols = (node as { cols?: Record<string, string> }).cols;
    const v = cols?.[id] ?? P.COL[id]!.value?.(node, path) ?? name;
    return id === 'attributes' ? v.replace('A', '') : v;
  };
  it.each(COLUMNS.map((c) => c.id))('writes every value of %s as the prototype does', (id) => {
    for (const { path, name } of rows) {
      expect(COL[id]!.value(appEntry(path, name), path), `${path}/${name}`).toBe(proto(id, path, name));
    }
  });

  // Where the prototype shows nothing, its figure only parks the row at one end, as the -1 of a missing value does.
  it.each(COLUMNS.filter((c) => c.num).map((c) => c.id))('sorts %s by the same figures as the prototype', (id) => {
    for (const { path, name } of rows.filter((r) => proto(id, r.path, r.name))) {
      expect(COL[id]!.num!(appEntry(path, name)), `${path}/${name}`).toBe(P.COL[id]!.num!(protoNode(path, name)));
    }
  });
});

const HERE = '/mnt/user';

describe('list width', () => {
  // At 1600 px with the sidebar, two panels and the preview pane, a panel's list is 424 px wide, and on a laptop
  // that shows 1536 px it is 392 px.
  it('fits the default columns beside the sidebar and the preview pane, eliding the name', () => {
    shell.width = 1536;
    Columns.reset();
    expect(parseFloat(Columns.minWidth(HERE)) * 16).toBeLessThanOrEqual(392);
  });
});

describe('a name with a width of its own', () => {
  beforeEach(() => {
    shell.width = 1536;
    Columns.reset();
  });
  afterEach(() => {
    shell.width = 1536;
    Columns.reset();
  });

  it('fills the row until somebody drags it', () => {
    expect(Columns.template(HERE)).toBe('minmax(0, 1fr) 6.5rem 7.5rem');
  });

  it('keeps its width and leaves the rest of the row empty behind the last column', () => {
    prefs.colWidths = { name: 20 };
    expect(Columns.template(HERE)).toBe('20rem 6.5rem 7.5rem');
    prefs.colWidths = { name: 20, modified: 4 };
    expect(Columns.template(HERE)).toBe('20rem 6.5rem 4rem');
  });

  it('keeps its width where it stands last or alone', () => {
    prefs.colWidths = { name: 20 };
    prefs.columns = ['size', 'modified', 'name'];
    expect(Columns.template(HERE)).toBe('6.5rem 7.5rem 20rem');
    prefs.columns = ['name'];
    expect(Columns.template(HERE)).toBe('20rem');
  });

  it('counts in full in the list width, so a wide name scrolls the list sideways', () => {
    prefs.colWidths = { name: 20 };
    expect(Columns.minWidth(HERE)).toBe('37rem');
  });

  it('fills a phone again, beside the size alone', () => {
    shell.width = 500;
    prefs.colWidths = { name: 30 };
    expect(Columns.template(HERE)).toBe('minmax(0, 1fr) 6.5rem');
  });
});

describe('size column', () => {
  const folder = (extra: object) => toEntry(toItem({ name: 'filme', dir: true, size: 0, mtime: '2026-11-02T09:00:00.000Z', mode: '0755', ...extra }));

  it('leaves the size of a folder not measured yet blank, and says 0 B for an empty one', () => {
    expect(COL.size!.value(folder({ sizeUnknown: true }), '/mnt/user')).toBe('');
    expect(COL.size!.value(folder({}), '/mnt/user')).toBe('0 B');
  });
});

describe('dragging the line between two columns', () => {
  const start = { size: 6.5, modified: 7.5, type: 8.5 };

  it('moves just that line: one column gains what the other gives up', () => {
    expect(Columns.lineMoved(HERE, 'size', 'modified', start, 1.25)).toMatchObject({ size: 7.75, modified: 6.25 });
    expect(Columns.lineMoved(HERE, 'size', 'modified', start, -2)).toMatchObject({ size: 4.5, modified: 9.5 });
  });

  it('widens and narrows the name on its own, leaving the column beside it as it was', () => {
    const named = { ...start, name: 20 };
    expect(Columns.lineMoved(HERE, 'name', 'size', named, 15)).toEqual({ name: 35 });
    expect(Columns.lineMoved(HERE, 'name', 'size', named, -8)).toEqual({ name: 12 });
  });

  it('stops where a column would get narrower than a short label', () => {
    expect(Columns.lineMoved(HERE, 'size', 'modified', start, 9)).toMatchObject({ size: 11.5, modified: 2.5 });
    expect(Columns.lineMoved(HERE, 'size', 'modified', start, -9)).toMatchObject({ size: 2.5, modified: 11.5 });
    expect(Columns.lineMoved(HERE, 'name', 'size', { ...start, name: 20 }, -30)).toEqual({ name: 7 });
  });

  it('takes a name fitted to short names further from where it stands', () => {
    expect(Columns.lineMoved(HERE, 'name', 'size', { ...start, name: 5 }, 1)).toEqual({ name: 6 });
    expect(Columns.lineMoved(HERE, 'name', 'size', { ...start, name: 5 }, -1)).toEqual({ name: 5 });
  });

  it('moves the end of the last column alone and holds the name where it is', () => {
    expect(Columns.lineMoved(HERE, 'modified', undefined, { modified: 7.5, name: 20 }, -3)).toEqual({ name: 20, modified: 4.5 });
    expect(Columns.lineMoved(HERE, 'modified', undefined, { modified: 7.5, name: 20 }, 3)).toEqual({ name: 20, modified: 10.5 });
    expect(Columns.lineMoved(HERE, 'modified', undefined, { modified: 7.5, name: 20 }, -20)).toEqual({ name: 20, modified: 2.5 });
  });

  it('leaves the name filling a phone when the last column changes', () => {
    shell.width = 500;
    expect(Columns.lineMoved(HERE, 'size', undefined, { size: 6.5, name: 12 }, -2)).toEqual({ size: 4.5 });
    shell.width = 1536;
  });

  it('keeps the widths in quarter rems', () => {
    expect(Columns.lineMoved(HERE, 'size', 'modified', start, 0.3)).toMatchObject({ size: 6.75, modified: 7.25 });
  });
});

describe('moving a column by its header', () => {
  afterEach(() => {
    Columns.reset();
  });

  it('puts a column where the one it is dropped on stood', () => {
    prefs.columns = ['name', 'size', 'modified', 'type'];
    expect(Columns.moved(HERE, 'modified', 'size')).toEqual(['name', 'modified', 'size', 'type']);
    expect(Columns.moved(HERE, 'size', 'type')).toEqual(['name', 'modified', 'type', 'size']);
  });

  it('moves the name like any other column, so the track number can stand before it', () => {
    prefs.columns = ['name', 'track', 'title'];
    expect(Columns.moved(HERE, 'track', 'name')).toEqual(['track', 'name', 'title']);
    expect(Columns.moved(HERE, 'name', 'title')).toEqual(['track', 'title', 'name']);
    prefs.columns = ['track', 'name', 'title'];
    expect(Columns.shown(HERE)).toEqual(['track', 'name', 'title']);
  });

  it('always shows the name, even in a set without it', () => {
    prefs.columns = ['size', 'modified'];
    expect(Columns.shown(HERE)).toEqual(['name', 'size', 'modified']);
    prefs.columns = ['name', 'size'];
    Columns.toggle(HERE, 'name');
    expect(Columns.shown(HERE)).toEqual(['name', 'size']);
  });

  it('gives back the default order and widths', () => {
    prefs.columns = ['name', 'modified', 'size'];
    prefs.colWidths = { size: 9, modified: 4 };
    Columns.reset();
    expect(Columns.shown(HERE)).toEqual(DEFAULT_COLUMNS);
    expect(prefs.colWidths).toEqual({});
  });
});

describe('columns of a folder', () => {
  const MUSIC = '/mnt/user/musik', ALBUM = '/mnt/user/musik/Dido/No Angel';
  afterEach(() => {
    Columns.reset();
  });

  it('come from the general set while no folder has its own', () => {
    prefs.columns = ['name', 'size', 'track'];
    prefs.colWidths = { size: 9 };
    expect(Columns.shown(ALBUM)).toEqual(['name', 'size', 'track']);
    expect(Columns.width(ALBUM, 'size')).toBe('9rem');
  });

  it('stay with the folder they were changed in and pass to its subfolders', () => {
    Columns.put(MUSIC, { columns: ['track', 'name', 'title'] });
    expect(Columns.shown(MUSIC)).toEqual(['track', 'name', 'title']);
    expect(Columns.shown(ALBUM)).toEqual(['track', 'name', 'title']);
    expect(Columns.shown('/mnt/user/filme')).toEqual(DEFAULT_COLUMNS);
    expect(Columns.shown('/mnt/user')).toEqual(DEFAULT_COLUMNS);
    expect(prefs.columns).toEqual(DEFAULT_COLUMNS);
  });

  it('come from the nearest folder above that has its own', () => {
    Columns.put('/mnt/user', { columns: ['name', 'type'] });
    Columns.put(MUSIC, { columns: ['track', 'name'] });
    expect(Columns.shown(ALBUM)).toEqual(['track', 'name']);
    expect(Columns.shown('/mnt/user/filme/Sintel (2010)')).toEqual(['name', 'type']);
    expect(Columns.shown('/mnt')).toEqual(DEFAULT_COLUMNS);
  });

  it('start from the set the folder had, so a new width keeps the order and an order keeps the widths', () => {
    prefs.columns = ['name', 'size', 'track'];
    prefs.colWidths = { size: 9 };
    Columns.put(MUSIC, { widths: { ...Columns.widths(MUSIC), track: 3 } });
    expect(Columns.shown(ALBUM)).toEqual(['name', 'size', 'track']);
    expect(Columns.widths(ALBUM)).toEqual({ size: 9, track: 3 });
    Columns.put(ALBUM, { columns: Columns.moved(ALBUM, 'track', 'name') });
    expect(Columns.shown(ALBUM)).toEqual(['track', 'name', 'size']);
    expect(Columns.widths(ALBUM)).toEqual({ size: 9, track: 3 });
    expect(prefs.colWidths).toEqual({ size: 9 });
  });

  it('take their widths for dragging the line from the folder', () => {
    Columns.put(MUSIC, { widths: { name: 20 } });
    expect(Columns.template(ALBUM)).toBe('20rem 6.5rem 7.5rem');
    expect(Columns.template('/mnt/user/filme')).toBe('minmax(0, 1fr) 6.5rem 7.5rem');
    expect(Columns.lineMoved(ALBUM, 'size', 'modified', { size: 6.5, modified: 7.5 }, 1)).toEqual({ name: 20, size: 7.5, modified: 6.5 });
  });

  it('switch a column on and off in the folder alone', () => {
    Columns.toggle(MUSIC, 'track');
    expect(Columns.shown(ALBUM)).toEqual([...DEFAULT_COLUMNS, 'track']);
    expect(Columns.shown('/mnt/user/filme')).toEqual(DEFAULT_COLUMNS);
  });

  it('become the set of every folder when taken for all folders', () => {
    Columns.put('/mnt/user', { columns: ['name', 'type'] });
    Columns.put(MUSIC, { columns: ['track', 'name'], widths: { track: 3 } });
    Columns.forAll(ALBUM);
    expect(prefs.columns).toEqual(['track', 'name']);
    expect(prefs.colWidths).toEqual({ track: 3 });
    expect(prefs.folderColumns).toEqual({});
    expect(Columns.shown('/mnt/user/filme')).toEqual(['track', 'name']);
  });

  it('pass to every folder below when taken for the folder and its subfolders', () => {
    Columns.put('/mnt/user', { columns: ['name', 'type'] });
    Columns.put(ALBUM, { columns: ['name', 'size'] });
    Columns.put('/mnt/user/musikalisch', { columns: ['name', 'modified'] });
    Columns.put(MUSIC, { columns: ['track', 'name'] });
    Columns.forTree(MUSIC);
    expect(Columns.own(MUSIC)).toBe(true);
    expect(Columns.own(ALBUM)).toBe(false);
    expect(Columns.shown(ALBUM)).toEqual(['track', 'name']);
    expect(Columns.shown('/mnt/user/musikalisch')).toEqual(['name', 'modified']);
    expect(Columns.shown('/mnt/user/filme')).toEqual(['name', 'type']);
  });

  it('follow the folder above again once the folder drops its own', () => {
    Columns.put('/mnt/user', { columns: ['name', 'type'] });
    Columns.put(MUSIC, { columns: ['track', 'name'] });
    expect(Columns.own(MUSIC)).toBe(true);
    expect(Columns.own(ALBUM)).toBe(false);
    Columns.inherit(MUSIC);
    expect(Columns.own(MUSIC)).toBe(false);
    expect(Columns.shown(ALBUM)).toEqual(['name', 'type']);
  });

  it('all go back to the defaults on a reset', () => {
    Columns.put(MUSIC, { columns: ['track', 'name'] });
    prefs.columns = ['name', 'type'];
    Columns.reset();
    expect(prefs.folderColumns).toEqual({});
    expect(Columns.shown(ALBUM)).toEqual(DEFAULT_COLUMNS);
  });
});
