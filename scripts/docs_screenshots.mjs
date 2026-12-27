// Takes the pictures of the documentation site from the real interface, running against the fixture server and its
// made-up tree, the way .github/assets/screenshots/render.mjs takes the README pictures. Each one is the bare interface
// at 1440x900 unless the shot names its own view, without a frame, saved to docs/assets/screenshots/. A shot marked
// light is taken in both themes, as name-dark.png and name-light.png. With --de the interface is German and the files
// keep the fixture's German names, saved as name.de.png beside the English ones for the German pages.
//
// Needs npm ci in frontend/ and prototype/. A fixture server already listening on the port is used as it is.
//
// Run: node scripts/docs_screenshots.mjs [--de] [name ...]
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const repo = resolve(import.meta.dirname, '..');
const out = join(repo, 'docs', 'assets', 'screenshots');
const { chromium } = createRequire(join(repo, 'prototype', 'package.json'))('playwright');

const HOST = 'nas.local';
const PORT = 8480;
const VIEW = { width: 1440, height: 900 };

const DE = process.argv.includes('--de');
// What the recipes click, in the words of the German interface.
const UI = {
  View: 'Ansicht', Tools: 'Werkzeuge', File: 'Datei', Go: 'Gehe zu', Settings: 'Einstellungen', Layout: 'Darstellung',
  'Keyboard shortcuts': 'Tastenkürzel', General: 'Allgemein', Shares: 'Freigaben', Remotes: 'Fernziele', Sources: 'Quellen',
  System: 'System', Info: 'Info', Integrations: 'Anbindungen', 'Account & security': 'Konto & Sicherheit',
  'Users & groups': 'Benutzer & Gruppen', 'Access rules': 'Zugriffsregeln', 'Choose columns': 'Spalten wählen',
  Synchronise: 'Synchronisieren', 'Duplicate files': 'Doppelte Dateien', 'Make checksums': 'Prüfsummen erstellen',
  Trash: 'Papierkorb', Share: 'Freigeben', Activity: 'Aktivität', Jobs: 'Aufgaben', Colour: 'Farbe', Tags: 'Schlagworte',
  'Mark differences': 'Unterschiede markieren', Copy: 'Kopieren', 'In the background': 'Im Hintergrund',
  'Set a password': 'Passwort setzen', 'API tokens': 'API-Tokens', 'Create a token': 'Token erstellen',
  'Add a user': 'Benutzer anlegen', 'Add a rule': 'Regel anlegen', Office: 'Office', 'Pick an office server': 'Office-Server wählen',
  WebDAV: 'WebDAV', 'MCP server': 'MCP-Server', 'Choose a client': 'Client wählen', Terminal: 'Terminal',
};
const ui = (label) => {
  if (!DE) return label;
  if (!(label in UI)) throw new Error(`no German label for ${label}`);
  return UI[label];
};
// What the recipes type, where a word for word translation of the name would not do.
const TYPED = { compare: 'vergleich', 'Here are the photos from the weekend': 'Hier sind die Fotos vom Wochenende' };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const panel = (tab, i) => tab.locator(`[data-panel="${i}"]`);
const row = (tab, i, name) => panel(tab, i).getByText(local(name), { exact: true }).first();
// A plain click marks the first name, and Ctrl adds the rest without dropping it.
async function mark(tab, i, first, ...rest) {
  await row(tab, i, first).click();
  for (const name of rest) await row(tab, i, name).click({ modifiers: ['Control'] });
}
const dialog = (tab) => tab.locator('.glim-window').last();

// A click low in a panel's list makes it the active one without touching a row.
async function focus(tab, i) {
  const box = await panel(tab, i).boundingBox();
  await tab.mouse.click(box.x + box.width / 2, box.y + box.height - 70);
}

async function go(tab, path) {
  await tab.keyboard.press('Control+l');
  await sleep(300);
  await tab.keyboard.type(local(path));
  await tab.keyboard.press('Enter');
  await sleep(800);
}

async function pair(tab, left, right) {
  await focus(tab, 1);
  await go(tab, right);
  await focus(tab, 0);
  await go(tab, left);
}

async function menu(tab, top, item) {
  await tab.getByRole('menuitem', { name: ui(top), exact: true }).click();
  await sleep(400);
  if (item) {
    await tab.getByRole('menuitem', { name: ui(item), exact: true }).first().click();
    await sleep(900);
  }
}

async function settings(tab, page) {
  await tab.getByRole('button', { name: ui('Settings') }).click();
  await sleep(800);
  await tab.getByText(ui(page), { exact: true }).first().click();
  await sleep(1000);
}

// Brings the settings card with this badge to the top of the page.
async function card(tab, badge) {
  await tab.evaluate((name) => {
    const b = [...document.querySelectorAll('.glim-badge')].find((x) => x.textContent.trim().toLowerCase() === name.toLowerCase());
    const c = b.closest('.glim-notch-card');
    c.style.scrollMarginTop = '70px';
    c.scrollIntoView();
  }, ui(badge));
  await sleep(500);
}

async function toggle(tab, badge) {
  const c = tab.locator('.glim-notch-card').filter({ has: tab.locator('.glim-badge', { hasText: new RegExp(`^${ui(badge)}$`, 'i') }) });
  await c.locator('[role="switch"], input[type="checkbox"]').first().click({ force: true });
  await sleep(1200);
}

const button = (tab, name) => tab.getByRole('button', { name: ui(name), exact: true }).last();

const NOW = JSON.parse(readFileSync(join(repo, 'testing', 'fixture', 'prototype.json'), 'utf8')).now;
const MIN = 60_000;
const DAY = 1440 * MIN;
const ago = (ms) => new Date(NOW - ms).toISOString();

// The fixture server has no sign-in kit, so the pictures get its answers from here: a server where nobody has a
// password yet. Sessions, tokens and passkeys only show once the account signs in with a password.
const KIT = '/api/signin/v1/';
const KIT_ANSWERS = {
  options: { open: true, owner: false, minPassword: 12, signedIn: true, passkeys: false, services: [] },
  me: { name: 'jdp', role: 'admin', via: 'open', owner: false, password: false, twoFactor: false, recoveryLeft: 0, fresh: true, askPassword: true },
  settings: { askPassword: true },
  'me/sessions': {
    sessions: [
      { id: 'a1', via: 'password', created: ago(9 * DAY), seen: ago(MIN), from: '192.168.10.16', agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0', current: true },
      { id: 'a2', via: 'passkey', created: ago(20 * DAY), seen: ago(120 * MIN), from: '192.168.30.50', agent: 'Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0', current: false },
    ],
  },
  'me/tokens': { tokens: [{ id: 't1', name: 'backup-script', scopes: ['all'], created: ago(30 * DAY), used: ago(DAY) }] },
  'me/passkeys': {
    passkeys: [
      { id: 'p1', name: 'Windows Hello', created: ago(60 * DAY), used: ago(3 * MIN), rpID: 'localhost', synced: false, here: true },
      { id: 'p2', name: 'Phone', created: ago(120 * DAY), used: ago(50 * DAY), rpID: 'cannon.tower.lan', synced: true, here: false },
    ],
  },
  'methods/oidc': { services: [] },
  'methods/presets': { presets: [] },
  roles: { roles: ['admin', 'user'], serviceRole: 'user' },
};

// An account with a password, for the pages that only show up once one is set.
const WITH_PASSWORD = {
  '/api/v1/me': (me) => ({ ...me, signIn: true }),
  [`${KIT}options`]: (o) => ({ ...o, open: false }),
  [`${KIT}me`]: (me) => ({ ...me, account: '3', via: 'password', password: true, twoFactor: true, recoveryLeft: 8 }),
};
const signedOut = (offer) => ({
  '/api/v1/me': () => ({ status: 401 }),
  [`${KIT}me`]: () => ({ status: 401 }),
  [`${KIT}options`]: (o) => ({ ...o, open: false, signedIn: false, ...offer }),
});

// What only the desktop app answers, as an empty computer: the fixture server stands for a server.
const ON_THE_COMPUTER = {
  '/api/v1/filemanager': { on: false },
  '/api/v1/fs/templates': { templates: [] },
  '/api/v1/places': { folders: [], volumes: [] },
  '/api/v1/shell': { menu: '', properties: false, runAs: [] },
  '/api/v1/clipboard': { files: [], cut: false, skipped: 0 },
};

const SHOTS = [
  {
    name: 'panels', light: true,
    async prepare(tab) {
      await focus(tab, 1);
      await go(tab, '/mnt/user/backups');
      await focus(tab, 0);
      await tab.keyboard.press('Control+t');
      await go(tab, '/mnt/user/photos');
      await tab.keyboard.press('Control+t');
      await go(tab, '/mnt/user/isos');
      await tab.keyboard.press('Control+Tab');
      await sleep(500);
      await row(tab, 0, 'ubuntu-24.04.3-desktop-amd64.iso').click();
    },
  },
  { name: 'menu-view', prepare: (tab) => menu(tab, 'View') },
  { name: 'menu-tools', prepare: (tab) => menu(tab, 'Tools') },
  {
    name: 'palette',
    async prepare(tab) {
      await tab.keyboard.press('Control+k');
      await sleep(800);
      await tab.keyboard.type(local('compare'));
    },
  },
  {
    name: 'shortcuts',
    async prepare(tab) {
      await focus(tab, 0);
      await tab.keyboard.press('F1');
      await sleep(1000);
    },
  },
  { name: 'settings-keys', prepare: (tab) => settings(tab, 'Keyboard shortcuts') },
  {
    name: 'copy',
    async prepare(tab) {
      await pair(tab, '/mnt/user/downloads', '/mnt/user/backups');
      await mark(tab, 0, 'Big.Buck.Bunny.2008.1080p.mkv', 'Photos-Holiday-2026.zip');
      await tab.keyboard.press('F5');
    },
  },
  {
    name: 'quicklook', prefs: { quickInfo: true },
    async prepare(tab) {
      await pair(tab, '/mnt/user/photos/Holiday', '/mnt/user/photos/2026');
      await row(tab, 0, 'DSC_0006.jpg').click();
      await tab.keyboard.press('Space');
      await sleep(3000);
    },
  },
  {
    name: 'preview-pane', prefs: { sidePane: true },
    async prepare(tab) {
      await tab.keyboard.press('Control+b');
      await sleep(600);
      // Without the sidebar the panels move, so only the right one is steered.
      await focus(tab, 1);
      await go(tab, '/mnt/user/photos/Holiday');
      await row(tab, 1, 'DSC_0004.jpg').click();
    },
  },
  {
    name: 'menu-layout',
    async prepare(tab) {
      await focus(tab, 0);
      await go(tab, '/mnt/user/photos/2026');
      await menu(tab, 'View');
      await tab.getByRole('menuitem', { name: ui('Layout') }).hover();
    },
  },
  {
    name: 'gallery', light: true, prefs: { folderViews: { '/mnt/user/photos/2026': 'large' } },
    async prepare(tab) {
      await focus(tab, 0);
      await go(tab, '/mnt/user/photos/2026');
      await tab.keyboard.press('Control+1');
      await sleep(800);
      await row(tab, 0, 'IMG_0203.jpg').click();
    },
  },
  {
    name: 'columns',
    async prepare(tab) {
      await focus(tab, 0);
      await menu(tab, 'View', 'Choose columns');
    },
  },
  {
    name: 'quick-filter',
    async prepare(tab) {
      await pair(tab, '/mnt/user/photos/2026', '/mnt/user/photos');
      await tab.keyboard.press('/');
      await sleep(300);
      await tab.keyboard.type('IMG_021');
    },
  },
  {
    name: 'search',
    async prepare(tab) {
      await focus(tab, 0);
      await tab.keyboard.press('Alt+F7');
      await sleep(1000);
      await dialog(tab).locator('input').first().fill('*.iso');
      await sleep(300);
    },
  },
  {
    name: 'compare',
    async prepare(tab) {
      await pair(tab, '/mnt/user/documents', '/mnt/user/backups/documents');
      await tab.keyboard.press('Control+Shift+c');
      await sleep(1500);
    },
  },
  {
    name: 'compare-marked', toasts: true,
    async prepare(tab) {
      await pair(tab, '/mnt/user/documents', '/mnt/user/backups/documents');
      await tab.keyboard.press('Control+Shift+c');
      await sleep(1500);
      await button(tab, 'Mark differences').click();
      await sleep(4500);
    },
  },
  {
    name: 'sync',
    async prepare(tab) {
      await pair(tab, '/mnt/user/documents', '/mnt/user/backups/documents');
      await menu(tab, 'Tools', 'Synchronise');
      await sleep(800);
    },
  },
  {
    name: 'duplicates',
    async prepare(tab) {
      await pair(tab, '/mnt/user/photos', '/mnt/user/backups');
      await menu(tab, 'Tools', 'Duplicate files');
      await sleep(1500);
    },
  },
  {
    name: 'disk-usage',
    async prepare(tab) {
      await pair(tab, '/mnt/user', '/mnt/user/backups');
      await tab.keyboard.press('Alt+d');
      await sleep(2000);
    },
  },
  {
    name: 'rename',
    async prepare(tab) {
      await pair(tab, '/mnt/user/photos/Holiday', '/mnt/user/photos');
      await tab.keyboard.press('Control+a');
      await tab.keyboard.press('Control+m');
      await sleep(1200);
      const name = dialog(tab).locator('input').first();
      await name.fill(local('Holiday-[C3]'));
      await sleep(800);
    },
  },
  {
    name: 'pack',
    async prepare(tab) {
      await pair(tab, '/mnt/user/documents', '/mnt/user/backups');
      await mark(tab, 0, 'docker-compose.yml', 'server.go');
      await tab.keyboard.press('Alt+p');
      await sleep(1200);
    },
  },
  {
    name: 'archive',
    async prepare(tab) {
      await pair(tab, '/mnt/user/downloads', '/mnt/user/backups');
      await row(tab, 0, 'Photos-Holiday-2026.zip').dblclick();
      await sleep(1500);
    },
  },
  {
    name: 'checksums',
    async prepare(tab) {
      await pair(tab, '/mnt/user/isos', '/mnt/user/backups');
      await tab.keyboard.press('Control+a');
      await menu(tab, 'File', 'Make checksums');
      await sleep(2500);
    },
  },
  {
    name: 'editor',
    async prepare(tab) {
      await focus(tab, 1);
      await go(tab, '/mnt/user/documents');
      await mark(tab, 1, 'docker-compose.yml', 'server.go');
      await tab.keyboard.press('F4');
      await sleep(2500);
    },
  },
  {
    name: 'viewer',
    async prepare(tab) {
      await pair(tab, '/mnt/user/photos/Holiday', '/mnt/user/photos');
      await row(tab, 0, 'DSC_0004.jpg').click();
      await tab.keyboard.press('F3');
      await sleep(2500);
    },
  },
  {
    name: 'trash',
    async prepare(tab) {
      await menu(tab, 'Go', 'Trash');
      await sleep(800);
    },
  },
  { name: 'settings-general', prepare: (tab) => settings(tab, 'General') },
  {
    name: 'share',
    async prepare(tab) {
      await pair(tab, '/mnt/user/photos/Holiday', '/mnt/user/backups');
      await row(tab, 0, 'DSC_0004.jpg').click();
      await menu(tab, 'File', 'Share');
      await dialog(tab).locator('textarea').fill(local('Here are the photos from the weekend'));
    },
  },
  { name: 'settings-shares', prepare: (tab) => settings(tab, 'Shares') },
  {
    name: 'context-menu',
    async prepare(tab) {
      await pair(tab, '/mnt/user/downloads', '/mnt/user/backups');
      await row(tab, 0, 'setup-notes.md').click({ button: 'right' });
      await sleep(600);
      await tab.getByRole('menuitem', { name: ui('Colour') }).hover();
      await sleep(800);
    },
    keepPointer: true,
  },
  {
    name: 'tags',
    async prepare(tab) {
      await pair(tab, '/mnt/user/downloads', '/mnt/user/backups');
      await row(tab, 0, 'setup-notes.md').click({ button: 'right' });
      await sleep(600);
      await tab.getByRole('menuitem', { name: ui('Tags') }).click();
      await sleep(800);
    },
  },
  {
    name: 'properties',
    view: { height: 1180 },
    async prepare(tab) {
      await pair(tab, '/mnt/user/downloads', '/mnt/user/backups');
      await row(tab, 0, 'setup-notes.md').click();
      await tab.keyboard.press('Alt+Enter');
      await sleep(1200);
    },
  },
  {
    name: 'conflict',
    async prepare(tab) {
      await pair(tab, '/mnt/user/documents', '/mnt/user/backups/documents');
      await row(tab, 0, 'Taxes 2025.xlsx').click();
      await tab.keyboard.press('F5');
      await sleep(1000);
      await button(tab, 'Copy').click();
      await sleep(1500);
    },
  },
  {
    name: 'move-in-use',
    // The fixture knows no Docker or libvirt, so the answer comes from here.
    api: {
      '/api/v1/usedby': () => ({
        users: {
          '/mnt/user/isos': [
            { kind: 'container', name: 'netbootxyz', state: 'running', at: '/assets', holds: true },
            { kind: 'vm', name: 'Ubuntu', state: 'running', at: '/mnt/user/isos/ubuntu-24.04.3-desktop-amd64.iso' },
          ],
        },
      }),
    },
    async prepare(tab) {
      await pair(tab, '/mnt/user', '/mnt/user/backups');
      await row(tab, 0, 'isos').click();
      await tab.keyboard.press('F6');
      await sleep(1500);
    },
  },
  {
    name: 'delete',
    async prepare(tab) {
      await pair(tab, '/mnt/user/downloads', '/mnt/user/backups');
      await row(tab, 0, 'setup-notes.md').click();
      await tab.keyboard.press('F8');
      await sleep(1200);
    },
  },
  { name: 'remotes', prepare: (tab) => settings(tab, 'Remotes') },
  {
    name: 'remote-add',
    async prepare(tab) {
      await settings(tab, 'Remotes');
      await tab.locator('[data-add="cloud"]').click();
      await sleep(1500);
    },
  },
  {
    name: 'remote-sftp',
    async prepare(tab) {
      await settings(tab, 'Remotes');
      await tab.locator('[data-add="protocol"]').click();
      await sleep(1500);
      await dialog(tab).getByText('SFTP', { exact: true }).first().click();
      await sleep(1000);
      const fields = dialog(tab).locator('input[type=text], input:not([type])');
      await fields.nth(0).fill('192.168.1.20');
      await fields.nth(1).fill('backup');
    },
  },
  {
    name: 'remote-browse',
    async prepare(tab) {
      await focus(tab, 0);
      await go(tab, '/remotes/gdrive');
      await focus(tab, 1);
      await go(tab, '/mnt/user/documents');
      await focus(tab, 0);
    },
  },
  { name: 'account-no-password', prepare: (tab) => settings(tab, 'Account & security') },
  {
    name: 'set-password',
    async prepare(tab) {
      await settings(tab, 'Account & security');
      await button(tab, 'Set a password').click();
      await sleep(800);
    },
  },
  {
    name: 'sign-in', api: signedOut(),
    async prepare(tab) {
      await tab.locator('#cl-user').fill('anna');
    },
  },
  {
    name: 'sign-in-oidc', api: signedOut({ services: [{ id: 'config', provider: 'pocket-id', name: '' }] }),
  },
  { name: 'account', api: WITH_PASSWORD, host: 'localhost', prepare: (tab) => settings(tab, 'Account & security') },
  {
    name: 'account-tokens', api: WITH_PASSWORD, host: 'localhost',
    async prepare(tab) {
      await settings(tab, 'Account & security');
      await card(tab, 'API tokens');
    },
  },
  {
    name: 'token-add', api: WITH_PASSWORD, host: 'localhost',
    async prepare(tab) {
      await settings(tab, 'Account & security');
      await card(tab, 'API tokens');
      await button(tab, 'Create a token').click();
      await sleep(800);
    },
  },
  { name: 'users', prepare: (tab) => settings(tab, 'Users & groups') },
  {
    name: 'user-add',
    async prepare(tab) {
      await settings(tab, 'Users & groups');
      await tab.getByText(ui('Add a user')).click();
      await sleep(800);
      const fields = dialog(tab).locator('input');
      await fields.nth(0).fill('lena');
      await fields.nth(1).fill('Lena');
    },
  },
  { name: 'rules', prepare: (tab) => settings(tab, 'Access rules') },
  {
    name: 'rule-add',
    async prepare(tab) {
      await settings(tab, 'Access rules');
      await tab.getByText(ui('Add a rule')).click();
      await sleep(800);
    },
  },
  {
    name: 'office',
    async prepare(tab) {
      await settings(tab, 'Integrations');
      await card(tab, 'Office');
    },
  },
  {
    name: 'office-tiles',
    async prepare(tab) {
      await settings(tab, 'Integrations');
      await card(tab, 'Office');
      await button(tab, 'Pick an office server').click();
      await sleep(1200);
    },
  },
  {
    name: 'webdav',
    async prepare(tab) {
      await settings(tab, 'Shares');
      await card(tab, 'WebDAV');
      await toggle(tab, 'WebDAV');
    },
  },
  {
    name: 'mcp',
    async prepare(tab) {
      await settings(tab, 'Integrations');
      await tab.waitForFunction((de) => (de ? /2 Schlüssel aktiv/ : /2 keys active/).test(document.body.innerText), DE);
      await card(tab, 'MCP server');
    },
  },
  {
    name: 'mcp-clients',
    async prepare(tab) {
      await settings(tab, 'Integrations');
      await card(tab, 'MCP server');
      await tab.getByText(ui('Choose a client')).click();
      await sleep(1000);
    },
  },
  {
    name: 'mcp-connect',
    async prepare(tab) {
      await settings(tab, 'Integrations');
      await card(tab, 'MCP server');
      await tab.getByText(ui('Choose a client')).click();
      await sleep(1000);
      await dialog(tab).getByText('Claude Code', { exact: true }).click();
      await sleep(1200);
    },
  },
  { name: 'sources', prepare: (tab) => settings(tab, 'Sources') },
  { name: 'system', prepare: (tab) => settings(tab, 'System') },
  // The fixture keeps the switch, so it comes after the plain System page.
  {
    name: 'terminal-switch',
    async prepare(tab) {
      await settings(tab, 'System');
      await card(tab, 'Terminal');
      await toggle(tab, 'Terminal');
    },
  },
  { name: 'info', prepare: (tab) => settings(tab, 'Info') },
  {
    name: 'activity',
    async prepare(tab) {
      await menu(tab, 'Go', 'Activity');
      await sleep(800);
    },
  },
  { name: 'desktop', desktop: true },
  // The fixture keeps what a job changed, so the copy that runs comes last.
  {
    name: 'jobs',
    async prepare(tab) {
      await pair(tab, '/mnt/user/downloads', '/mnt/user/backups');
      await row(tab, 0, 'debian-13.1.0-amd64-netinst.iso').click();
      await tab.keyboard.press('F5');
      await sleep(1000);
      await button(tab, 'Copy').click();
      await sleep(300);
      // The copy window stays with its job and would cover the list, unless the copy was quick enough to close it.
      await button(tab, 'In the background').click({ timeout: 1500 }).catch(() => {});
      await sleep(300);
      await menu(tab, 'Tools', 'Jobs');
    },
  },
];

// The fixture keeps /api/v1 in memory, so a server of its own starts from the same tree.
async function fixture() {
  const up = () => fetch(`http://127.0.0.1:${PORT}/api/v1/system`).then((r) => r.ok, () => false);
  if (await up()) return null;
  const vite = join(repo, 'frontend', 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(process.execPath, [vite, '--mode', 'fixture', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    { cwd: join(repo, 'frontend'), env: { ...process.env, __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: HOST }, stdio: 'ignore' });
  process.once('exit', () => child.kill());
  for (let waited = 0; !(await up()); waited += 250) {
    if (child.exitCode !== null || waited > 120_000) throw new Error(`the fixture server on port ${PORT} did not come up`);
    await sleep(250);
  }
  return child;
}

// The fixture's tree, sample files and settings were written in German, and the unit tests and goldens depend on those
// names. So every answer is put into English on its way to the page, and every path the page sends goes back into
// German before the fixture sees it.
const NAMES = [
  ['fotos', 'photos'], ['Fotos', 'Photos'], ['Urlaub', 'Holiday'], ['urlaub', 'holiday'],
  ['dokumente', 'documents'], ['Dokumente', 'Documents'], ['filme', 'movies'], ['Filme', 'Movies'],
  ['serien', 'series'], ['Staffel', 'Season'], ['musik', 'music'], ['Musik', 'Music'],
  ['unfertig', 'incomplete'], ['teil1', 'part1'], ['altes-iso', 'old-iso'], ['Bewerbung', 'Application'],
  ['Rechnung', 'Invoice'], ['rechnung', 'invoice'], ['alte-rechnung', 'old-invoice'],
  ['Oktober', 'October'], ['März', 'March'],
  ['Steuer', 'Taxes'], ['Präsentation', 'Presentation'], ['Mietvertrag', 'Lease'], ['Einkaufsliste', 'Shopping-list'],
  ['notizen.txt', 'notes.txt'], ['notizen-leer.txt', 'notes-empty.txt'], ['alte-notizen.txt', 'old-notes.txt'],
  ['Notiz: wichtig?.txt', 'Note: important?.txt'], ['aktuell.md', 'current.md'], ['beste-bilder.txt', 'best-pictures.txt'],
  ['Lebenslauf', 'Resume'], ['Notizbuch', 'Notebook'], ['test-ordner', 'test-folder'], ['Strand', 'Beach'],
  ['backup-skript', 'backup-script'], ['nas-keller', 'nas-basement'], ['keller', 'basement'], ['archiv', 'archive'],
  ['wichtig', 'important'], ['prüfen', 'review'], ['fertig', 'done'], ['für Anna', 'for Anna'],
  ['gast', 'guest'], ['Gast', 'Guest'], ['familie', 'family'], ['Alles, auch Einstellungen', 'Everything, settings too'],
  ['USB-Stick', 'USB stick'], ['Fernziele', 'Remotes'], ['Erster Versuch', 'First try'],
  ['Große Abbilder', 'Large images'], ['Diesen Monat geändert', 'Changed this month'],
];
// Too short to be safe anywhere but as a whole step of a path.
const STEPS = [['alt', 'old'], ['leer', 'empty'], ['neu', 'new']];
// Only ever read, so they need no way back: the sample texts, a few labels, and the compose file's port, which differs
// from the template's.
const ENGLISH = [
  ['# Nur im internen Netz, CannonCommander spricht ihn über den Namen an', '# Internal network only, CannonCommander reaches it by name'],
  ['networks: [intern]', 'networks: [internal]'], ['  intern:', '  internal:'],
  ['8443:8080', '8480:80'], ['8443  CannonCommander', '8480  CannonCommander'],
  ['Claude Code auf dem Laptop', 'Claude Code on the laptop'],
  ['"name":"Handy"', '"name":"Phone"'],
  ['Rohes Disk-Image', 'Raw disk image'], ['CRC-Fehler bei', 'CRC error in'],
  ['dateien.example.org', 'files.example.org'],
  ['# Server neu aufsetzen', '# Setting the server up again'],
  ['Kurze Liste für den Fall, dass der USB-Stick stirbt.', 'A short list for when the USB stick dies.'],
  ['## Vorher', '## Before'], ['## Danach', '## After'],
  ['Flash-Backup liegt in', 'Flash backup is in'],
  ['Lizenzschlüssel im Passwortmanager', 'Licence key in the password manager'],
  ['Neuen Stick mit dem **USB Creator** vorbereiten', 'Prepare a new stick with the **USB Creator**'],
  ['Backup auf den neuen Stick entpacken', 'Unpack the backup onto the new stick'],
  ['Lizenz auf den neuen Stick übertragen', 'Move the licence to the new stick'],
  ['Array starten, Docker-Container prüfen', 'Start the array, check the Docker containers'],
  ['Die Disk-Zuordnung steht in', 'The disk assignment is in'],
  ['Ohne die Datei die Platten nach Seriennummer zuordnen.', 'Without that file, match the drives by serial number.'],
  ['| Platte | Seriennummer | Rolle |', '| Drive | Serial number | Role |'],
  ['Mehr dazu im [Unraid-Handbuch]', 'More in the [Unraid manual]'],
  ['Server-Notizen', 'Server notes'],
  ['Parity-Check läuft jeden ersten Sonntag im Monat um 3 Uhr.', 'The parity check runs on the first Sunday of every month at 3 am.'],
  ['Disk 2 zeigt 8 umgeschriebene Sektoren, beobachten.', 'Disk 2 shows 8 reallocated sectors, keep an eye on it.'],
  ['Cache-Pool ist ein Mirror aus zwei 1-TB-NVMe.', 'The cache pool is a mirror of two 1 TB NVMe drives.'],
  ['Zu erledigen', 'To do'],
  ['USV-Akku tauschen (gekauft am 12.03.2023)', 'Replace the UPS battery (bought in March 2023)'],
  ['appdata-Backup auf den Keller-NAS spiegeln', 'Mirror the appdata backup to the NAS in the basement'],
  ['Plex auf das neue Image umstellen', 'Move Plex to the new image'],
  ['# Einkaufsliste', '# Shopping list'], ['- [ ] Milch', '- [ ] Milk'], ['Brot vom Bäcker', 'Bread from the bakery'],
  ['Kaffeebohnen', 'Coffee beans'], ['Batterien AA für die Fernbedienung', 'AA batteries for the remote'],
  ['SATA-Kabel, 50 cm, 2 Stück', 'SATA cables, 50 cm, two of them'],
  ['Für das Fotobuch 2026', 'For the 2026 photo book'], ['Sonnenaufgang am See', 'Sunrise at the lake'],
  ['Berge, Blick nach Westen', 'Mountains, looking west'], ['Abendlicht', 'Evening light'],
  ['Strand am ersten Tag', 'Beach on the first day'], ['Hafen bei Nacht', 'Harbour at night'],
  ['# Notizbuch', '# Notebook'], ['## Ideen', '## Ideas'], ['## Bücher', '## Books'],
  ['Fotos automatisch nach Jahr sortieren', 'Sort photos by year automatically'],
  ['Backups einmal im Monat testweise zurückspielen', 'Restore a backup once a month as a test'],
  ['*Der Name des Windes*, angefangen im Oktober.', '*The Name of the Wind*, started in October.'],
];

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Names also travel URL-encoded, and the longest goes first, so a whole name wins over a word inside it.
function rule(pairs, [before, after]) {
  const forms = new Map(pairs.flatMap(([from, to]) => {
    const encoded = encodeURIComponent(from);
    return encoded === from ? [[from, to]] : [[from, to], [encoded, encodeURIComponent(to)]];
  }));
  const any = [...forms.keys()].sort((a, b) => b.length - a.length).map(escape).join('|');
  return [`${before}(?:${any})${after}`, [...forms]];
}
// Uses nothing from outside, so the page can build the same one for the server's events.
function translator({ fixed = [], rules }) {
  const steps = rules.map(([source, forms]) => {
    const pattern = new RegExp(source, 'gu'), map = new Map(forms);
    return (s) => s.replace(pattern, (m) => map.get(m));
  });
  return (s) => steps.reduce((t, step) => step(t), fixed.reduce((t, [from, to]) => t.replaceAll(from, to), s));
}
const WORD = ['(?:(?<![\\p{L}\\p{N}])|(?<=%2F|%20))', '(?![\\p{L}\\p{N}])'];
const STEP = ['(?<=^|[/"]|%2F)', '(?=$|[/"?&\\s]|%2F)'];
const back = (pairs) => pairs.map(([de, en]) => [en, de]);
const OUT = { fixed: ENGLISH, rules: [rule(NAMES, WORD), rule(STEPS, STEP)] };
const english = translator(OUT);
const german = translator({ rules: [rule(back(NAMES), WORD), rule(back(STEPS), STEP)] });
const namesIn = translator({ rules: [rule(back(NAMES), WORD)] });
// The recipes name files and folders in English. The German pictures take them as the fixture has them.
const local = (s) => (DE ? TYPED[s] ?? german(s) : s);

// Job results and folder changes arrive as server events, which tab.route cannot rewrite, so the page does it.
function englishEvents(translator, out) {
  const english = translator(out), wrapped = new WeakMap();
  const wrap = (fn) => {
    if (typeof fn !== 'function') return fn;
    if (!wrapped.has(fn)) {
      wrapped.set(fn, function (e) {
        return fn.call(this, e instanceof MessageEvent ? new MessageEvent(e.type, { data: english(e.data), lastEventId: e.lastEventId, origin: e.origin }) : e);
      });
    }
    return wrapped.get(fn);
  };
  window.EventSource = class extends window.EventSource {
    addEventListener(type, fn, options) { super.addEventListener(type, wrap(fn), options); }
    removeEventListener(type, fn, options) { super.removeEventListener(type, wrapped.get(fn) ?? fn, options); }
  };
}

// Only strings that hold a path go back: a bare word such as a column kind can be English on both sides.
const inGerman = (v) => typeof v === 'string' ? (v.includes('/') ? german(v) : v)
  : Array.isArray(v) ? v.map(inGerman)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, inGerman(x)])) : v;

const inGermanKit = (body) => body && JSON.parse(german(JSON.stringify(body)).replaceAll('"name":"Phone"', '"name":"Handy"'));

function toFixture(request) {
  // The fetch runs in Node, which knows nothing of the browser's mapping for the made-up host.
  const url = new URL(request.url().replace(`//${HOST}:`, '//127.0.0.1:'));
  url.pathname = url.pathname.split('/').map((p) => {
    const plain = decodeURIComponent(p), changed = namesIn(plain);
    return changed === plain ? p : encodeURIComponent(changed);
  }).join('/');
  for (const [k, v] of [...url.searchParams]) if (v.includes('/') && german(v) !== v) url.searchParams.set(k, german(v));
  const sent = request.postData();
  const json = sent && /json/.test(request.headers()['content-type'] || '');
  return { url: url.href, ...(json && { postData: JSON.stringify(inGerman(JSON.parse(sent))) }) };
}

async function capture(browser, shot, theme) {
  const ctx = await browser.newContext({ viewport: { ...VIEW, ...shot.view }, colorScheme: theme, locale: DE ? 'de-DE' : 'en-US', timezoneId: 'Europe/Vienna' });
  const tab = await ctx.newPage();
  await tab.clock.install({ time: NOW + MIN });
  await tab.addInitScript((prefs) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('cannoncommander-prefs', JSON.stringify(prefs));
    sessionStorage.setItem('seeded', '1');
  }, { language: DE ? 'de' : 'en', theme, motion: 'off', ...shot.prefs });
  if (!DE) await tab.addInitScript(`(${englishEvents})(${translator}, ${JSON.stringify(OUT)})`);
  await tab.route(`**${KIT}**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    const known = DE ? inGermanKit(KIT_ANSWERS[path.slice(KIT.length)]) : KIT_ANSWERS[path.slice(KIT.length)];
    const body = shot.api?.[path] ? shot.api[path](known ?? {}) : known;
    if (!body || route.request().method() !== 'GET') return route.fulfill({ status: 404, json: { error: 'notFound' } });
    return body.status ? route.fulfill({ status: body.status, json: { error: 'signInFirst' } }) : route.fulfill({ json: body });
  });
  await tab.route('**/api/v1/**', async (route) => {
    if (route.request().resourceType() === 'eventsource') return route.continue();
    const path = new URL(route.request().url()).pathname;
    if (shot.desktop && path in ON_THE_COMPUTER) return route.fulfill({ json: ON_THE_COMPUTER[path] });
    const res = await route.fetch(DE ? { url: route.request().url().replace(`//${HOST}:`, '//127.0.0.1:') } : toFixture(route.request()));
    const change = shot.api?.[path];
    if (change) {
      const body = change(await res.json().catch(() => ({})));
      return body.status ? route.fulfill({ status: body.status, json: { status: body.status } }) : route.fulfill({ response: res, status: 200, json: body });
    }
    const type = res.headers()['content-type'] || '';
    if (!/json|text/.test(type)) return route.fulfill({ response: res });
    let body = await res.text();
    if (shot.desktop && path === '/api/v1/system') {
      body = JSON.stringify({ ...JSON.parse(body), deployment: 'desktop', os: 'linux' });
    }
    await route.fulfill({ response: res, body: DE ? body : english(body) });
  });
  await tab.goto(`http://${shot.host ?? HOST}:${PORT}/`, { timeout: 240_000 });
  await tab.waitForLoadState('networkidle');
  await sleep(1500);
  await shot.prepare?.(tab);
  // The pointer of the last click would light up whatever sits under it.
  if (!shot.keepPointer) await tab.mouse.move(VIEW.width - 1, VIEW.height - 1);
  // Notes from earlier steps, such as a disk spinning up, would cover the picture.
  if (!shot.toasts) await tab.addStyleTag({ content: '.glim-toast-stack { display: none !important; }' });
  await sleep(1200);
  const file = `${shot.name}${shot.light ? `-${theme}` : ''}${DE ? '.de' : ''}.png`;
  await tab.screenshot({ path: join(out, file), caret: 'hide' });
  await ctx.close();
  return file;
}

const names = process.argv.slice(2).filter((a) => a !== '--de');
const shots = names.length ? SHOTS.filter((s) => names.includes(s.name)) : SHOTS;
if (shots.length < names.length) throw new Error(`no such picture: ${names.filter((n) => !SHOTS.some((s) => s.name === n)).join(', ')}`);

mkdirSync(out, { recursive: true });
const server = await fixture();
const browser = await chromium.launch({ args: ['--disable-lcd-text', `--host-resolver-rules=MAP ${HOST} 127.0.0.1`] });
let failed = 0;
try {
  for (const shot of shots) {
    for (const theme of shot.light ? ['dark', 'light'] : ['dark']) {
      try {
        console.log(`wrote ${await capture(browser, shot, theme)}`);
      } catch (e) {
        failed++;
        console.error(`${shot.name}: ${e.message.split('\n')[0]}`);
      }
    }
  }
} finally {
  await browser.close();
  server?.kill();
}
process.exitCode = failed ? 1 : 0;
