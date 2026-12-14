import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type App, type Component, createApp, h, nextTick } from 'vue';
import type { Item } from '@/api/client';
import { run } from '@/core/actions';
import { host } from '@/core/host';
import { prefs } from '@/core/prefs';
import WindowHost from '@/core/WindowHost.vue';
import { win, winStack } from '@/core/windows';
import { loadFeatures } from '@/features';
import ClientWin from '@/features/config/mcp/ClientWin.vue';
import ExportWin from '@/features/config/wins/ExportWin.vue';
import GroupWin from '@/features/config/wins/GroupWin.vue';
import ImportWin from '@/features/config/wins/ImportWin.vue';
import RuleWin from '@/features/config/wins/RuleWin.vue';
import ShareWin from '@/features/config/wins/ShareWin.vue';
import SourceWin from '@/features/config/wins/SourceWin.vue';
import UserWin from '@/features/config/wins/UserWin.vue';
import { editColours, editItemTags, editTags } from '@/features/labels';
import { openWelcome } from '@/features/welcome';
import { registerFileActions } from '@/files/actions';
import { setLanguage } from '@/i18n';
import { useListing } from '@/stores/listing';
import { usePanels } from '@/stores/panels';

const HERE = '/mnt/user/Fotos';
const item = (name: string, dir = false): Item => ({ name, dir, size: 1, time: 0, mode: '0664', owner: 'jdp', group: 'jdp' });
let app: App;

beforeAll(() => {
  setLanguage('de');
  setActivePinia(createPinia());
  Object.assign(host, { desktop: false, os: 'linux' });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('fetch', vi.fn(async () => new Response('[]', { status: 404 })));
  usePanels();
  registerFileActions();
  loadFeatures();
});
beforeEach(() => {
  winStack.splice(0);
  Object.assign(prefs, { dual: true });
  const F = usePanels();
  F.T().path = HERE;
  F.T().marked = new Set();
  useListing().lists.set(HERE, { path: HERE, items: [item('Urlaub.jpg'), item('Strand.jpg'), item('Alben', true)] });
  app = createApp({ render: () => h(WindowHost) });
  app.mount(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  app.unmount();
  document.body.innerHTML = '';
});

async function shown() {
  await vi.waitFor(() => expect(winStack.length).toBeGreaterThan(0));
  for (let i = 0; i < 5; i++) await nextTick();
  const card = document.querySelector('.glim-window')!;
  return {
    frame: winStack.at(-1)!.house,
    head: card.querySelector('.house--form .house-head')?.textContent?.trim(),
    pic: !!card.querySelector('.house-stage svg'),
  };
}
const form = (head: string) => ({ frame: 'form', head, pic: true });

describe('a form window from the file list', () => {
  it.each([
    ['selectPattern', 'Nach Muster markieren'],
    ['columns', 'Spalten'],
    ['arrowLoop', 'In ArrowLoop planen'],
    ['profiles', 'Fenster-Profile'],
    ['installApp', 'CannonCommander als App'],
  ])('%s leads with a picture and says what it sets up', async (id, head) => {
    run(id);
    expect(await shown()).toEqual(form(head));
  });

  it('names what its properties belong to', async () => {
    usePanels().T().marked = new Set(['Urlaub.jpg']);
    run('props');
    expect(await shown()).toEqual(form('Urlaub.jpg'));
  });

  it('shares several entries together under one head', async () => {
    usePanels().T().marked = new Set(['Urlaub.jpg', 'Strand.jpg']);
    run('share');
    expect(await shown()).toEqual(form('Sammelfreigabe'));
  });

  it.each([
    ['colours', editColours, 'Farben'],
    ['tags', editTags, 'Schlagworte'],
    ['tags of a file', () => editItemTags([item('Urlaub.jpg')], HERE), 'Schlagworte für Urlaub.jpg'],
  ])('for %s leads with a picture', async (_, open, head) => {
    open();
    expect(await shown()).toEqual(form(head));
  });

  it('greets with the logo over the ways to work', async () => {
    openWelcome();
    expect(await shown()).toEqual(form('Schön, dass du da bist! Wie möchtest du arbeiten?'));
  });
});

describe('a form window of the settings', () => {
  const share = { id: 's1', slug: 'x', url: 'https://cc.test/s/x', paths: ['/mnt/user/Fotos/Urlaub 2026'], owner: 'jdp', created: 0, expires: 0, views: 0, password: false, message: '' };
  const client = { id: 'other', name: '', group: 'local', tile: '', setup: { kind: 'other' }, key: { kind: 'other' } };
  it.each<[string, Component, Record<string, unknown>, string]>([
    ['a new user', UserWin, { user: null, users: [], groups: [], saved: () => {} }, 'Benutzer anlegen'],
    ['a new group', GroupWin, { group: null, users: [], groups: [], saved: () => {} }, 'Gruppe anlegen'],
    ['a new rule', RuleWin, { index: null, rules: [], users: [], save: async () => {} }, 'Regel anlegen'],
    ['a share', ShareWin, { share, saved: () => {} }, 'Urlaub 2026'],
    ['a new source', SourceWin, { source: null, all: [], saved: () => {} }, 'Quelle hinzufügen'],
    ['the export', ExportWin, {}, 'Einstellungen exportieren'],
    ['the import', ImportWin, {}, 'Einstellungen importieren'],
  ])('for %s leads with a picture and its head', async (_, body, props, head) => {
    win({ title: head, house: 'form', body, props });
    expect(await shown()).toEqual(form(head));
  });

  it('connects a client under its own mark', async () => {
    win({ title: 'x', house: 'form', wide: true, body: ClientWin, props: {
      client, state: () => null, reload: async () => {}, admin: false, endpoint: { origin: '', endpointPath: '' }, connector: '', made: () => {}, oauthChanged: () => {},
    } });
    expect(await shown()).toEqual(form('Anderer Client verbinden'));
  });
});
