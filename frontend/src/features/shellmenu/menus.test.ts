import type { MenuEntry as GlimEntry, MenuItem as GlimItem } from '@glimstone/vue';
import { createPinia, setActivePinia } from 'pinia';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Item } from '@/api/client';
import { host } from '@/core/host';
import { closeMenu, menuState, toGlim } from '@/core/menu';
import { prefs } from '@/core/prefs';
import * as toasts from '@/core/toast';
import { loadDesktopFeatures, loadFeatures } from '@/features';
import { registerFileActions } from '@/files/actions';
import { listMenu, rowMenu } from '@/files/menus';
import { setLanguage } from '@/i18n';
import { useListing } from '@/stores/listing';
import { usePanels } from '@/stores/panels';
import { shell } from './shell';

const HERE = '/C/Users/jdp/Downloads';
const item = (name: string, dir = false): Item => ({ name, dir, size: 1, time: 0, mode: '0664', owner: 'jdp', group: 'jdp' });
const isRow = (e: GlimEntry): e is GlimItem => e !== '-' && !('head' in e);
let posted: { url: string; body: Record<string, unknown> }[] = [];
let put: { path: string; there: boolean }[] = [];

const shown = () => toGlim(menuState.list ?? []).filter(isRow);

function rows(...names: string[]) {
  usePanels().T().marked = new Set(names);
  rowMenu(30, 40);
  return shown().map((r) => r.label);
}

function shiftRows(...names: string[]) {
  usePanels().T().marked = new Set(names);
  rowMenu(30, 40, true);
  return shown().map((r) => r.label);
}

beforeAll(async () => {
  setLanguage('de');
  setActivePinia(createPinia());
  usePanels();
  registerFileActions();
  loadFeatures();
  await loadDesktopFeatures();
});

beforeEach(() => {
  const F = usePanels();
  F.T().path = HERE;
  useListing().lists.set(HERE, { path: HERE, items: [item('setup.exe'), item('Brief.txt'), item('Fotos', true)] });
  Object.assign(host, { desktop: true, os: 'windows' });
  Object.assign(shell, { menu: 'native', properties: true, runAs: ['.exe', '.cmd'], startMenu: ['.exe'], started: [] });
  delete prefs.menuHidden;
  delete prefs.menuWhen;
  delete prefs.menuOrder;
  posted = [];
  put = [];
  closeMenu();
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') posted.push({ url, body: JSON.parse(String(init.body)) });
    if (url.endsWith('/shell/startmenu')) {
      if (init?.method === 'PUT') put.push(JSON.parse(String(init.body)));
      return Response.json({ programs: put.at(-1)?.there ? [put.at(-1)!.path] : [] });
    }
    return new Response(null, { status: url.includes('/openwith') ? 404 : 204 });
  }));
});

describe('the row menu in the desktop app', () => {
  it('ends with the properties, right below the system menu', () => {
    for (const labels of [rows('Brief.txt'), shiftRows('Brief.txt')]) {
      expect(labels.at(-1)).toBe('Eigenschaften und Rechte');
      expect(labels.at(-2)).toBe('Weitere Optionen anzeigen');
    }
    expect(toGlim(menuState.list ?? []).at(-2)).toBe('-');
  });

  it('ends the menu of empty space with the properties too', () => {
    listMenu(5, 6, true);
    const labels = shown().map((r) => r.label);
    expect(labels.slice(-2)).toEqual(['Weitere Optionen anzeigen', 'Eigenschaften und Rechte']);
  });

  it('shows the short menu on a plain right click', () => {
    expect(rows('Brief.txt')).toEqual([
      'Ansehen', 'Bearbeiten', 'Öffnen mit', 'Öffnen', 'Ausschneiden', 'Kopieren in die Ablage', 'Umbenennen',
      'Pfad kopieren', 'Freigeben', 'Verpacken', 'Verknüpfung erstellen', 'Farbe', 'Schlagworte', 'Löschen',
      'Weitere Optionen anzeigen', 'Eigenschaften und Rechte',
    ]);
  });

  it('adds the rarer rows on Shift, each in its group', () => {
    const labels = shiftRows('Brief.txt');
    for (const row of ['Kopieren', 'Verschieben', 'Prüfsummen erstellen', 'Symbolische Verknüpfung', 'Hart verlinken', 'Verknüpfung erstellen']) expect(labels).toContain(row);
    expect(labels.indexOf('Verschieben')).toBeLessThan(labels.indexOf('Freigeben'));
    expect(labels.indexOf('Verknüpfung erstellen')).toBeLessThan(labels.indexOf('Farbe'));
    expect(posted).toEqual([]);
  });

  it('offers to run a program as administrator below opening it, on Shift', () => {
    expect(rows('setup.exe')).not.toContain('Als Administrator ausführen');
    const labels = shiftRows('setup.exe');
    expect(labels.indexOf('Als Administrator ausführen')).toBe(labels.indexOf('Öffnen') + 1);
    expect(shiftRows('Brief.txt')).not.toContain('Als Administrator ausführen');
  });

  it('puts a program into the Start menu and takes it out again', async () => {
    const toast = vi.spyOn(toasts, 'toast').mockImplementation(() => undefined as never);
    const row = (label: string) => shown().find((r) => r.label === label)!;
    const labels = rows('setup.exe');
    expect(labels.indexOf('Ins Startmenü aufnehmen')).toBe(labels.indexOf('Öffnen') + 1);
    expect(rows('Brief.txt').join()).not.toContain('Startmenü');
    rows('setup.exe');
    row('Ins Startmenü aufnehmen').onSelect!();
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/^setup ist jetzt im Startmenü\./)));

    expect(rows('setup.exe')).toContain('Aus dem Startmenü nehmen');
    row('Aus dem Startmenü nehmen').onSelect!();
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith('setup ist nicht mehr im Startmenü.'));
    expect(rows('setup.exe')).toContain('Ins Startmenü aufnehmen');
    expect(put).toEqual([{ path: HERE + '/setup.exe', there: true }, { path: HERE + '/setup.exe', there: false }]);
  });

  it('notices when a program left the Start menu elsewhere', async () => {
    shell.started = [HERE + '/setup.exe'];
    expect(rows('setup.exe')).toContain('Aus dem Startmenü nehmen');
    dispatchEvent(new Event('focus'));
    await vi.waitFor(() => expect(shell.started).toEqual([]));
  });

  it('keeps the cloud rows for Shift', () => {
    useListing().lists.set(HERE, { path: HERE, items: [{ ...item('Bericht.docx'), cloud: 'online' }] });
    expect(rows('Bericht.docx')).not.toContain('Speicher freigeben');
    expect(shiftRows('Bericht.docx')).toEqual(expect.arrayContaining(['Immer auf diesem Gerät behalten', 'Speicher freigeben']));
  });

  it('leaves out what the person hid', () => {
    prefs.menuHidden = ['row:clipCut', 'row:moreOptions'];
    const labels = shiftRows('Brief.txt');
    expect(labels).not.toContain('Ausschneiden');
    expect(labels).not.toContain('Weitere Optionen anzeigen');
    expect(labels.at(-1)).toBe('Eigenschaften und Rechte');
  });

  it('opens the extended system menu from Weitere Optionen anzeigen on Shift', () => {
    shiftRows('Brief.txt');
    shown().at(-2)!.onSelect!();
    expect(posted).toEqual([{ url: '/api/v1/shell/menu', body: { paths: [HERE + '/Brief.txt'], x: 30, y: 40, extended: true, background: false } }]);
  });

  it('keeps the menu of empty space short, with more on Shift', () => {
    listMenu(5, 6);
    const short = shown().map((r) => r.label);
    expect(short).toContain('Aktualisieren');
    expect(short).not.toContain('Nach Muster markieren');
    listMenu(5, 6, true);
    expect(shown().map((r) => r.label)).toContain('Nach Muster markieren');
    expect(posted).toEqual([]);
  });
});
