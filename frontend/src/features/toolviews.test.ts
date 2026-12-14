import { createPinia, setActivePinia } from 'pinia';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item } from '@/api/client';
import { type Diff, tools } from '@/api/tools';
import { run } from '@/core/actions';
import { host } from '@/core/host';
import { prefs } from '@/core/prefs';
import { winStack } from '@/core/windows';
import { loadFeatures } from '@/features';
import { jobsWindow } from '@/features/jobs';
import { openEditor } from '@/features/editor';
import { openViewer } from '@/features/viewer';
import { setLanguage } from '@/i18n';
import { useListing } from '@/stores/listing';
import { usePanels } from '@/stores/panels';
import { pickFolder } from '@/ui/picker';

const HERE = '/mnt/user/Fotos';
const item = (name: string): Item => ({ name, dir: false, size: 1, time: 0, mode: '0664', owner: 'jdp', group: 'jdp' });
const top = () => winStack.at(-1);
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeAll(() => {
  setLanguage('de');
  setActivePinia(createPinia());
  Object.assign(host, { desktop: false, os: 'linux' });
  usePanels();
  loadFeatures();
});

beforeEach(() => {
  const F = usePanels();
  winStack.splice(0);
  vi.restoreAllMocks();
  Object.assign(prefs, { dual: false });
  F.T().path = HERE;
  F.T().marked = new Set();
  useListing().lists.set(HERE, { path: HERE, items: [item('Urlaub.jpg'), item('Notizen.txt'), item('Liste.txt')] });
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
});

describe('the tool windows', () => {
  it.each(['multiRename', 'renameEditor', 'cleanup', 'duplicates', 'search', 'collection', 'shortcuts'])('%s leads with its name above its list', async (id) => {
    usePanels().T().marked = new Set(['Urlaub.jpg']);
    await settle();
    run(id);
    await settle();
    expect(top()).toMatchObject({ house: 'tool' });
  });

  it('the jobs leads with its name above its list', () => {
    jobsWindow();
    expect(top()).toMatchObject({ house: 'tool' });
  });

  it('the jobs asks once more before it removes the finished ones', () => {
    jobsWindow();
    expect(top()!.foot.find((f) => f.label === 'Fertige entfernen')).toMatchObject({ sure: 'Wirklich entfernen?' });
  });

  it('the collection asks once more before it empties', () => {
    run('collection');
    expect(top()!.foot.find((f) => f.label === 'Leeren')).toMatchObject({ sure: 'Wirklich leeren?' });
  });

  it('the folder picker leads with its name above its tree', () => {
    void pickFolder({ start: HERE });
    expect(top()).toMatchObject({ house: 'tool' });
  });

  it('the sync leads with its name above its steps', () => {
    const F = usePanels();
    prefs.dual = true;
    F.T(1).path = '/mnt/user/Archiv';
    run('sync');
    expect(top()).toMatchObject({ house: 'tool' });
  });
});

describe('the view windows', () => {
  it.each(['diskUsage', 'docs', 'whatsNew'])('%s fills the screen and leads with its name', async (id) => {
    run(id);
    await vi.waitFor(() => expect(top()).toBeDefined());
    expect(top()).toMatchObject({ house: 'view' });
  });

  it('the file compare fills the screen and leads with its name', async () => {
    usePanels().T().marked = new Set(['Notizen.txt', 'Liste.txt']);
    const side = { path: '', size: 1, mtime: '2026-12-01T00:00:00Z' };
    vi.spyOn(tools, 'diff').mockResolvedValue({ left: side, right: side, binary: false, hunks: 0, rows: [] } as unknown as Diff);
    run('diff');
    await vi.waitFor(() => expect(top()).toBeDefined());
    expect(top()).toMatchObject({ house: 'view' });
  });

  it('the viewer fills the screen and leads with its name', () => {
    openViewer(item('Urlaub.jpg'), HERE);
    expect(top()).toMatchObject({ house: 'view', title: 'Urlaub.jpg' });
  });

  it('the editor fills the screen and leads with its name', async () => {
    await openEditor([item('Neu.txt')], HERE, true);
    expect(top()).toMatchObject({ house: 'view' });
  });
});
