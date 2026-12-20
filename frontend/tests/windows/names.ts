// node tests/windows/names.ts [app-url] [shots-dir]: opens the windows that ask about a file on one with a very long
// name, in the app running with `VITE_E2E=1 vite --mode fixture`, and checks that none scrolls sideways and that a
// short name leaves them as wide as ever. Playwright comes from the prototype's own install.
// The file gets its own name back at the end.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..', '..', '..');
const { chromium } = createRequire(join(root, 'prototype', 'package.json'))('playwright') as typeof import('playwright');
const app = process.argv[2] || 'http://localhost:5194/';
const shots = resolve(process.argv[3] || join(root, 'testing', 'out', 'names'));
mkdirSync(shots, { recursive: true });

const HERE = '/mnt/user/downloads';
const LONG = 'Die.unglaublich.lange.Reise.eines.Dateinamens.S01E07.German.DL.1080p.WEB.H264.Abenteuer.im.Sommerurlaub';
const LONGER = `${LONG}_${'Sicherung_aller_Originale_und_bearbeiteten_Fassungen_'.repeat(2)}`;
const WINDOWS = ['copy', 'move', 'delete', 'deleteNow', 'pack', 'split', 'checksum', 'share', 'symlink', 'newFolder', 'props'];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 950 }, locale: 'de-AT' });
let failed = 0;
const check = (what: string, ok: unknown, seen?: unknown) => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `: ${JSON.stringify(seen)}`}`);
};
const rename = (from: string, to: string) => page.evaluate(([path, name]) => fetch('/api/v1/fs/rename', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path, name }),
}).then((r) => r.ok), [`${HERE}/${from}`, to] as const);

// Opens the action's window on the file and reads its width and the boxes in it that scroll sideways.
async function open(id: string, name: string) {
  await page.evaluate(`while (winStack.length) CC.closeWin(); Files.active = 0; Files.go(${JSON.stringify(HERE)}, 0)`);
  await page.waitForFunction((n) => {
    const F = (window as never as { Files: { T(i: number): { cursor: number; marked: Set<string> }; entries(i: number): { name: string }[] } }).Files;
    const k = F.entries(0).findIndex((e) => e.name === n);
    if (k < 0) return false;
    F.T(0).cursor = k;
    F.T(0).marked = new Set();
    return true;
  }, name);
  await page.evaluate(`CC.run(${JSON.stringify(id)})`);
  await page.waitForSelector('.win', { timeout: 5000 });
  await page.waitForTimeout(500);
  return page.evaluate(() => {
    const w = [...document.querySelectorAll<HTMLElement>('.win')].at(-1)!, box = w.getBoundingClientRect();
    const scrolls = [...w.querySelectorAll<HTMLElement>('*')].filter((e) => ['auto', 'scroll'].includes(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1);
    return { width: Math.round(box.width), inside: box.left >= 0 && box.right <= innerWidth, scrolls: scrolls.map((e) => e.className) };
  });
}

await page.goto(app);
await page.waitForFunction('document.documentElement.dataset.e2e === "ready"', null, { timeout: 120000 });
await page.evaluate('Files.go("/mnt/user/backups", 1)');

const short: Record<string, number> = {};
let name = 'album.flac';
for (const id of WINDOWS) {
  const w = short[id] = (await open(id, name)).width;
  check(`${id} keeps its width with a short name`, [592, 640, 960].includes(w), w);
}
for (const [what, next] of [['long', LONG], ['longer', LONGER]] as const) {
  check(`the file takes the ${what} name`, await rename(name, `${next}.flac`));
  name = `${next}.flac`;
  for (const width of [1600, 390]) {
    await page.setViewportSize({ width, height: 950 });
    for (const id of WINDOWS) {
      const w = await open(id, name);
      check(`${id} shows a ${what} name without scrolling sideways at ${width} px`, w.inside && !w.scrolls.length && w.width <= 960, w);
      if (width === 1600 && ['delete', 'copy'].includes(id)) check(`${id} is wider for it`, w.width > short[id]!, w);
      if (['delete', 'copy', 'share'].includes(id)) await page.screenshot({ path: join(shots, `${id}-${what}-${width}.png`) });
    }
  }
  await page.setViewportSize({ width: 1600, height: 950 });
}

await rename(name, 'album.flac');
await browser.close();
console.log(failed ? `${failed} failed` : 'all in order');
process.exit(failed ? 1 : 0);
