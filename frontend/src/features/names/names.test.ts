import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api, toItem } from '@/api/client';
import { ops } from '@/api/ops';
import { usedby } from '@/api/usedby';
import { action, actions, run } from '@/core/actions';
import { host } from '@/core/host';
import { winStack } from '@/core/windows';
import { endDriveName, namingDrive, panelPlace } from '@/files/driveNames';
import { endInline, inline, saveInline } from '@/files/inline';
import { addMessages } from '@/i18n';
import { useListing } from '@/stores/listing';
import { usePanels } from '@/stores/panels';
import usedbyDe from '@/features/usedby/de.json';
import usedbyEn from '@/features/usedby/en.json';
import de from './de.json';
import en from './en.json';
import setup, { copyName } from './index';

addMessages('names', { de, en });
addMessages('usedby', { de: usedbyDe, en: usedbyEn });

describe('copyName', () => {
  it('puts the word before the ending', () => {
    expect(copyName('notizen.txt', new Set(['notizen.txt']), 'Kopie')).toBe('notizen Kopie.txt');
  });
  it('counts on when the name is taken', () => {
    expect(copyName('notizen.txt', new Set(['notizen Kopie.txt']), 'Kopie')).toBe('notizen Kopie 2.txt');
  });
  it('starts from the original when copying a copy', () => {
    expect(copyName('notizen Kopie 2.txt', new Set(['notizen Kopie.txt', 'notizen Kopie 2.txt']), 'Kopie')).toBe('notizen Kopie 3.txt');
  });
  it('leaves a folder or a hidden file without an ending', () => {
    expect(copyName('Urlaub', new Set(), 'Kopie')).toBe('Urlaub Kopie');
    expect(copyName('.env', new Set(), 'Kopie')).toBe('.env Kopie');
  });
});

describe('Umbenennen', () => {
  const file = (name: string, dir = false) => toItem({ name, dir, size: 1, mtime: '2026-11-08T10:00:00Z', mode: '644' });
  let files: string[] = [];
  beforeEach(async () => {
    setActivePinia(createPinia());
    history.replaceState(null, '', '/#/home/jdp');
    files = ['a.txt', 'b.txt'];
    vi.spyOn(api, 'fsList').mockImplementation(async (path) => ({ path, items: [...files.map((n) => file(n)), file('Citizen.Vigilante.2026.German.DTSHD.DL.2160p.UHD.BluRay.DV.HDR.x265-VECTOR', true)], etag: files.join() }));
    vi.spyOn(api, 'fsTree').mockResolvedValue({ path: '/', items: [] });
    vi.spyOn(usedby, 'of').mockResolvedValue({});
    winStack.splice(0);
    endInline();
    setup();
    await new Promise((r) => setTimeout(r, 0));
  });
  afterEach(() => {
    Object.assign(host, { desktop: false, os: '' });
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });
  const row = (idx: number, view = 'details') => {
    document.body.innerHTML = `<section class="panel" data-panel="0"><div class="list view-${view}"><div class="row" data-idx="${idx}"><span class="t">x</span></div></div></section>`;
  };
  const cursorOn = (name: string) => {
    const F = usePanels();
    F.T().cursor = F.entries().findIndex((k) => k.name === name);
    return F.T().cursor;
  };

  it.each([['the browser', false], ['the desktop app', true]])('renames in the row in %s', (_, desktop) => {
    Object.assign(host, { desktop, os: desktop ? 'windows' : '' });
    row(cursorOn('b.txt'));
    run('rename');
    expect(inline).toMatchObject({ panel: 0, folder: '/home/jdp', name: 'b.txt' });
    expect(winStack).toHaveLength(0);
  });

  it('names a drive in its row instead of renaming its folder', () => {
    const name = 'Citizen.Vigilante.2026.German.DTSHD.DL.2160p.UHD.BluRay.DV.HDR.x265-VECTOR';
    useListing().trees.set('/home/jdp', [{ name, path: '/home/jdp/' + name, hasDirs: true, kind: 'removable', label: 'Stick' }]);
    row(cursorOn(name));
    run('rename');
    expect(inline.panel).toBe(-1);
    expect(winStack).toHaveLength(0);
    expect(namingDrive('/home/jdp/' + name, panelPlace(0))).toBe(true);
    endDriveName();
  });

  it('keeps the window of its own for several entries', () => {
    const many = vi.fn();
    const had = actions.multiRename;
    action('multiRename', { label: 'multi', run: many });
    usePanels().T().marked = new Set(['a.txt', 'b.txt']);
    row(cursorOn('b.txt'));
    run('rename');
    expect(many).toHaveBeenCalledTimes(1);
    expect(inline.panel).toBe(-1);
    if (had) actions.multiRename = had;
    else delete actions.multiRename;
  });

  it('says at the field that a name is taken, and keeps it open', async () => {
    const renamed = vi.spyOn(ops, 'rename');
    row(cursorOn('b.txt'));
    run('rename');
    await saveInline('a.txt');
    expect(inline).toMatchObject({ panel: 0, name: 'b.txt', error: 'Diesen Namen gibt es hier schon' });
    expect(renamed).not.toHaveBeenCalled();
  });

  it("says at the field what the server holds against a name, and keeps it open", async () => {
    vi.spyOn(ops, 'rename').mockRejectedValue(new ApiError(400, { type: 'about:blank', title: 'Bad Request', status: 400, detail: 'Ein Name darf kein / enthalten' }));
    row(cursorOn('b.txt'));
    run('rename');
    await saveInline('a/b.txt');
    expect(inline).toMatchObject({ panel: 0, name: 'b.txt', error: 'Ein Name darf kein / enthalten' });
  });

  describe('of an entry a container uses', () => {
    const plex = { kind: 'container' as const, name: 'plex', state: 'running', at: '/config', holds: true };
    const start = () => {
      vi.spyOn(usedby, 'of').mockResolvedValue({ '/home/jdp/b.txt': [plex] });
      const renamed = vi.spyOn(ops, 'rename').mockResolvedValue({ path: '/home/jdp/c.txt' });
      row(cursorOn('b.txt'));
      run('rename');
      return { renamed, saved: saveInline('c.txt') };
    };

    it('asks once first and names who uses it', async () => {
      const { renamed, saved } = start();
      await vi.waitFor(() => expect(winStack).toHaveLength(1));
      expect(winStack[0]!.props).toMatchObject({ head: 'b.txt trotzdem umbenennen?', users: [plex] });
      expect(winStack[0]!.foot.map((f) => f.label)).toEqual(['Abbrechen', 'Umbenennen']);
      expect(renamed).not.toHaveBeenCalled();
      winStack[0]!.close();
      await saved;
    });

    it('keeps its name when the question is put away', async () => {
      const { renamed, saved } = start();
      await vi.waitFor(() => expect(winStack).toHaveLength(1));
      winStack[0]!.close();
      await saved;
      expect(renamed).not.toHaveBeenCalled();
      expect(inline.panel).toBe(-1);
    });

    it('renames it once that is confirmed', async () => {
      const { renamed, saved } = start();
      await vi.waitFor(() => expect(winStack).toHaveLength(1));
      winStack[0]!.foot.find((f) => f.primary)!.run!(document.body);
      winStack[0]!.close();
      await saved;
      expect(renamed).toHaveBeenCalledWith('/home/jdp/b.txt', 'c.txt', undefined);
    });
  });

  it('renames a file inside a folder a container uses without asking', async () => {
    vi.spyOn(usedby, 'of').mockResolvedValue({ '/home/jdp/b.txt': [{ kind: 'container', name: 'plex', at: '/movies/b.txt' }] });
    const renamed = vi.spyOn(ops, 'rename').mockResolvedValue({ path: '/home/jdp/c.txt' });
    row(cursorOn('b.txt'));
    run('rename');
    await saveInline('c.txt');
    expect(winStack).toHaveLength(0);
    expect(renamed).toHaveBeenCalledWith('/home/jdp/b.txt', 'c.txt', undefined);
  });

  it('ends quietly at the row when administrator rights are not wanted', async () => {
    Object.assign(host, { desktop: true, os: 'windows' });
    const renamed = vi.spyOn(ops, 'rename').mockRejectedValue(new ApiError(403, { type: 'about:blank', title: 'Forbidden', status: 403, code: 'denied' }));
    row(cursorOn('b.txt'));
    run('rename');
    const saved = saveInline('c.txt');
    await vi.waitFor(() => expect(winStack).toHaveLength(1));
    winStack[0]!.close();
    await saved;
    expect(renamed).toHaveBeenCalledTimes(1);
    expect(inline).toMatchObject({ panel: -1, error: '' });
  });

  it('renames an entry nothing uses without asking', async () => {
    const renamed = vi.spyOn(ops, 'rename').mockResolvedValue({ path: '/home/jdp/c.txt' });
    row(cursorOn('b.txt'));
    run('rename');
    await saveInline('c.txt');
    expect(winStack).toHaveLength(0);
    expect(renamed).toHaveBeenCalledWith('/home/jdp/b.txt', 'c.txt', undefined);
  });

  it('keeps a renamed entry selected where the sorting puts it', async () => {
    vi.spyOn(ops, 'rename').mockImplementation(async () => { files = ['a.txt', '0.txt']; return { path: '/home/jdp/0.txt' }; });
    const F = usePanels();
    F.T().marked = new Set(['b.txt']);
    row(cursorOn('b.txt'));
    run('rename');
    await saveInline('0.txt');
    expect(inline.panel).toBe(-1);
    expect([...F.T().marked]).toEqual(['0.txt']);
    expect(F.entries()[F.T().cursor]!.name).toBe('0.txt');
  });

  it('takes the window for a row that is not drawn, such as in the column view', () => {
    row(cursorOn('b.txt'), 'columns');
    run('rename');
    expect(inline.panel).toBe(-1);
    expect(winStack).toHaveLength(1);
  });

  it("selects a file's name up to its extension in the window, as the row does", () => {
    row(cursorOn('b.txt'), 'columns');
    run('rename');
    expect(winStack[0]!.props).toHaveProperty('stem', true);
  });

  it("selects all of a folder's name in the window", () => {
    row(cursorOn('Citizen.Vigilante.2026.German.DTSHD.DL.2160p.UHD.BluRay.DV.HDR.x265-VECTOR'), 'columns');
    run('rename');
    expect(winStack[0]!.props).not.toHaveProperty('stem', true);
  });

  it('selects only the part before the extension of a new file, and all of a new folder', () => {
    run('newFile');
    run('newFolder');
    expect(winStack.map((w) => !!w.props?.stem)).toEqual([true, false]);
  });

  const verb = () => winStack.at(-1)!.foot.find((f) => f.primary)!;
  const typed = (name: string) => { (winStack.at(-1)!.props!.st as { name: string }).name = name; };

  it('asks for a new folder in a house window and holds Anlegen back for a name that is there', () => {
    run('newFolder');
    expect(winStack[0]).toMatchObject({ house: 'name', props: { head: 'Neuer Ordner' } });
    expect(verb()).toMatchObject({ label: 'Anlegen', disabled: false });
    typed('a.txt');
    expect(verb().disabled).toBe(true);
    expect(winStack[0]!.props!.st).toMatchObject({ taken: true });
  });

  it('makes the folder under the name typed', async () => {
    const made = vi.spyOn(ops, 'mkdir').mockResolvedValue({ path: '/home/jdp/Sommer' });
    run('newFolder');
    typed('Sommer');
    verb().run!(document.body);
    expect(made).toHaveBeenCalledWith('/home/jdp/Sommer', undefined);
  });

  it('says how many entries go into a new folder with the selection', () => {
    usePanels().T().marked = new Set(['a.txt', 'b.txt']);
    run('folderWithSel');
    expect(winStack[0]).toMatchObject({ house: 'name', props: { head: 'Neuer Ordner mit Auswahl', sub: '2 Objekte kommen gleich hinein.', field: 'fws-name' } });
  });

  it('lets a rename in the window keep its name but not take one that is there', () => {
    row(cursorOn('b.txt'), 'columns');
    run('rename');
    expect(winStack[0]).toMatchObject({ house: 'name', props: { head: 'Umbenennen' } });
    expect(verb().disabled).toBe(false);
    typed('a.txt');
    expect(verb().disabled).toBe(true);
    typed('c.txt');
    expect(verb().disabled).toBe(false);
  });
});
