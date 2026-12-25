// Builds the README pictures: the web interface in dark mode, set into a tilted browser window on a transparent
// ground by scripts/frame_screenshots.py, once in a dark frame for GitHub's dark page and once in a light one.
//
// `capture` first takes the interface from the fixture server, the real app against the prototype's made-up tree,
// at 1080x720 in three times the pixels, into captures/. The MCP endpoint reads nas.local:8480, the template's
// default port. Without an argument the pictures are drawn from those captures, which needs uv. Names after it
// limit either step to those pictures.
//
// Run: node .github/assets/screenshots/render.mjs [capture] [name ...]
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const here = import.meta.dirname;
const repo = resolve(here, '..', '..', '..');
const captures = join(here, 'captures');
const { chromium } = createRequire(join(repo, 'prototype', 'package.json'))('playwright');

const HOST = 'nas.local';
const PORT = 8480;
const VIEW = { width: 1080, height: 720 };

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const panel = (tab, i) => tab.locator(`[data-panel="${i}"]`);

// A click low in a panel's list makes it the active one without touching a row. Up to 1100 pixels wide only the
// active panel shows, and the dots in its bar bring up the other one.
async function focus(tab, i) {
  const box = await panel(tab, i).boundingBox();
  if (!box) {
    await tab.locator(`[data-pswitch="${i}"]:visible`).first().click();
    await sleep(500);
    return;
  }
  await tab.mouse.click(box.x + box.width / 2, box.y + box.height - 70);
}

async function go(tab, path) {
  await tab.keyboard.press('Control+l');
  await sleep(300);
  await tab.keyboard.type(path);
  await tab.keyboard.press('Enter');
  await sleep(800);
}

const row = (tab, name) => tab.getByText(name, { exact: true }).first();

async function settings(tab, page) {
  await tab.getByRole('button', { name: 'Settings' }).click();
  await sleep(800);
  await tab.getByText(page, { exact: true }).first().click();
  await sleep(1000);
}

// In the order of the download buttons: the server first, then the desktop app.
const SHOTS = [
  {
    name: 'panels',
    async prepare(tab) {
      await focus(tab, 1);
      await go(tab, '/mnt/user/backups');
      await focus(tab, 0);
      await tab.keyboard.press('Control+t');
      await go(tab, '/mnt/user/fotos');
      await tab.keyboard.press('Control+t');
      await go(tab, '/mnt/user/isos');
      await tab.keyboard.press('Control+Tab');
      await sleep(500);
      await row(tab, 'ubuntu-24.04.3-desktop-amd64.iso').click();
    },
  },
  {
    name: 'copy',
    async prepare(tab) {
      await focus(tab, 1);
      await go(tab, '/mnt/user/backups');
      await focus(tab, 0);
      await row(tab, 'Big.Buck.Bunny.2008.1080p.mkv').click();
      await row(tab, 'Fotos-Urlaub-2026.zip').click({ modifiers: ['Control'] });
      await tab.keyboard.press('F5');
    },
  },
  {
    name: 'remotes',
    async prepare(tab) {
      await settings(tab, 'Remotes');
      await tab.getByText('Add a remote', { exact: true }).first().click();
    },
  },
  {
    name: 'preview',
    prefs: { sidePane: true },
    async prepare(tab) {
      await tab.keyboard.press('Control+b');
      await sleep(600);
      await focus(tab, 1);
      await go(tab, '/mnt/user/fotos');
      await focus(tab, 0);
      await go(tab, '/mnt/user/fotos/Urlaub');
      await row(tab, 'DSC_0004.jpg').click();
    },
  },
  {
    name: 'quicklook',
    prefs: { quickInfo: true },
    async prepare(tab) {
      await focus(tab, 1);
      await go(tab, '/mnt/user/fotos/2026');
      await focus(tab, 0);
      await go(tab, '/mnt/user/fotos/Urlaub');
      await row(tab, 'DSC_0006.jpg').click();
      await tab.keyboard.press('Space');
      await sleep(3000);
    },
  },
  {
    name: 'gallery',
    prefs: { folderViews: { '/mnt/user/fotos/2026': 'large' } },
    async prepare(tab) {
      await focus(tab, 0);
      await go(tab, '/mnt/user/fotos/2026');
      await tab.keyboard.press('Control+1');
      await sleep(800);
      await row(tab, 'IMG_0203.jpg').click();
    },
  },
  {
    name: 'editor',
    async prepare(tab) {
      await focus(tab, 1);
      await go(tab, '/mnt/user/dokumente');
      await row(tab, 'docker-compose.yml').click();
      await row(tab, 'server.go').click({ modifiers: ['Control'] });
      await tab.keyboard.press('F4');
    },
  },
  {
    name: 'mcp',
    async prepare(tab) {
      await tab.evaluate(() => fetch('/api/v1/mcp/keys/a1b2c3d4e5f60718293a4b5c6d7e8f90', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label: 'Claude Code on the laptop' }) }));
      await settings(tab, 'Integrations');
      await tab.waitForFunction(() => /2 keys active/.test(document.body.innerText));
      await tab.evaluate(() => {
        const badge = [...document.querySelectorAll('.glim-badge')].find((b) => /^MCP server/i.test(b.textContent.trim()));
        const card = badge.closest('.glim-notch-card');
        card.style.scrollMarginTop = '70px';
        card.scrollIntoView();
      });
    },
  },
  {
    name: 'desktop',
    desktop: true,
  },
];

// The fixture keeps /api/v1 in memory, so a server of its own starts every run from the same tree.
async function fixture() {
  const vite = join(repo, 'frontend', 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(process.execPath, [vite, '--mode', 'fixture', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    { cwd: join(repo, 'frontend'), env: { ...process.env, __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS: HOST }, stdio: 'ignore' });
  process.once('exit', () => child.kill());
  for (let waited = 0; !(await fetch(`http://127.0.0.1:${PORT}/api/v1/me`).then((r) => r.ok, () => false)); waited += 250) {
    if (child.exitCode !== null || waited > 120_000) throw new Error(`the fixture server on port ${PORT} did not come up`);
    await sleep(250);
  }
  return child;
}

// The fixture's sample files were written in German, and the compose file names another port than the template.
const ENGLISH = [
  ['# Nur im internen Netz, CannonCommander spricht ihn über den Namen an', '# Internal network only, CannonCommander reaches it by name'],
  ['8443:8080', '8480:80'],
];

// What only the desktop app answers, as an empty computer: the fixture server stands for a server.
const ON_THE_COMPUTER = {
  '/api/v1/filemanager': { on: false },
  '/api/v1/fs/templates': { templates: [] },
  '/api/v1/places': { folders: [], volumes: [] },
  '/api/v1/shell': { menu: '', properties: false, runAs: [] },
  '/api/v1/clipboard': { files: [], cut: false, skipped: 0 },
};

async function capture(browser, shot) {
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 3, colorScheme: 'dark', locale: 'en-US', timezoneId: 'Europe/Vienna' });
  const tab = await ctx.newPage();
  const now = JSON.parse(readFileSync(join(repo, 'testing', 'fixture', 'prototype.json'), 'utf8')).now;
  await tab.clock.install({ time: now + 60_000 });
  await tab.addInitScript((prefs) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('cannoncommander-prefs', JSON.stringify(prefs));
    sessionStorage.setItem('seeded', '1');
  }, { language: 'en', theme: 'dark', motion: 'subtle', ...shot.prefs });
  await tab.route('**/api/v1/**', async (route) => {
    if (route.request().resourceType() === 'eventsource') return route.continue();
    const path = new URL(route.request().url()).pathname;
    if (shot.desktop && path in ON_THE_COMPUTER) return route.fulfill({ json: ON_THE_COMPUTER[path] });
    // The fetch runs in Node, which knows nothing of the browser's mapping for the made-up host.
    const res = await route.fetch({ url: route.request().url().replace(`//${HOST}:`, '//127.0.0.1:') });
    const type = res.headers()['content-type'] || '';
    if (!/json|text/.test(type)) return route.fulfill({ response: res });
    let body = await res.text();
    if (shot.desktop && path === '/api/v1/system') {
      body = JSON.stringify({ ...JSON.parse(body), deployment: 'desktop', os: 'linux' });
    }
    for (const [from, to] of ENGLISH) body = body.replaceAll(from, to);
    await route.fulfill({ response: res, body });
  });
  await tab.goto(`http://${HOST}:${PORT}/`, { timeout: 120_000 });
  await tab.waitForLoadState('networkidle');
  await sleep(1500);
  await shot.prepare?.(tab);
  // The pointer of the last click would light up whatever sits under it, and the windows open with a short motion.
  // In the corner where the toasts come up it would hold the one a waking disk shows.
  await tab.mouse.move(0, 0);
  await sleep(1500);
  await tab.locator('.glim-toast').first().waitFor({ state: 'detached' });
  await tab.screenshot({ path: join(captures, `${shot.name}.png`), caret: 'hide' });
  await ctx.close();
}

const FRAME = [
  'run', '--no-project', '--python', '3.13', '--with', 'bpy', '--with', 'pillow',
  '--extra-index-url', 'https://download.blender.org/pypi/',
  'python', join(repo, 'scripts', 'frame_screenshots.py'),
];

function frame(shot) {
  const page = join(captures, `${shot.name}.png`);
  execFileSync('uv', [...FRAME, 'window', page, join(here, `${shot.name}.png`)], { stdio: 'inherit' });
  execFileSync('uv', [...FRAME, '--light', 'window', page, join(here, `${shot.name}-light.png`)], { stdio: 'inherit' });
}

const capturing = process.argv[2] === 'capture';
const names = process.argv.slice(capturing ? 3 : 2);
const shots = names.length ? SHOTS.filter((s) => names.includes(s.name)) : SHOTS;
if (shots.length < names.length) throw new Error(`no such picture: ${names.filter((n) => !SHOTS.some((s) => s.name === n)).join(', ')}`);

if (capturing) {
  mkdirSync(captures, { recursive: true });
  const server = await fixture();
  const browser = await chromium.launch({ args: ['--disable-lcd-text', `--host-resolver-rules=MAP ${HOST} 127.0.0.1`] });
  try {
    for (const shot of shots) {
      await capture(browser, shot);
      console.log(`captured ${shot.name}.png`);
    }
  } finally {
    await browser.close();
    server.kill();
  }
} else {
  for (const shot of shots) {
    frame(shot);
    console.log(`wrote ${shot.name}.png and ${shot.name}-light.png`);
  }
}
