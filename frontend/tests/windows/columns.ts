// node tests/windows/columns.ts [app-url] [shots-dir]: sizes the columns of the left panel in the app running with
// `VITE_E2E=1 vite --mode fixture`. A double click on a line has to fit the column before it to its content, narrower
// as well as wider, and once more without moving it; the line behind the last column has to make that one narrower.
// Playwright comes from the prototype's own install.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..', '..', '..');
const { chromium } = createRequire(join(root, 'prototype', 'package.json'))('playwright') as typeof import('playwright');
const app = process.argv[2] || 'http://localhost:5194/';
const shots = resolve(process.argv[3] || join(root, 'testing', 'out', 'columns'));
mkdirSync(shots, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 950 }, locale: 'de-AT' });
const errors: string[] = [];
page.on('pageerror', (e: Error) => errors.push(String(e).slice(0, 300)));
let failed = 0;
const check = (what: string, ok: unknown, seen?: unknown) => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `: ${JSON.stringify(seen)}`}`);
};

const list = page.locator('.panel .list').first();
// The width of every column, and whether any cell or label is cut off or the list scrolls sideways.
const state = () => list.evaluate((l) => {
  const tracks = getComputedStyle(l.querySelector('.lhead')!).gridTemplateColumns.split(' ').map(parseFloat);
  const ids = [...l.querySelectorAll<HTMLElement>('.lh')].map((h) => h.dataset.colid!);
  const cut = (id: string) => [...l.querySelectorAll<HTMLElement>(`.row > :nth-child(${ids.indexOf(id) + 1}), .lh[data-colid="${id}"] .lh-t`)]
    .flatMap((c) => [c, ...c.querySelectorAll<HTMLElement>('.t')]).some((c) => c.scrollWidth > c.clientWidth + 1 && getComputedStyle(c).display !== 'inline');
  return { width: Object.fromEntries(ids.map((id, i) => [id, tracks[i]!])), cut: Object.fromEntries(ids.map((id) => [id, cut(id)])), sideways: l.scrollWidth - l.clientWidth };
});
const grip = (id: string) => list.locator(`[data-grip="${id}"]`);
async function fit(id: string) {
  await grip(id).dblclick();
  await page.waitForTimeout(150);
  return state();
}
async function drag(id: string, by: number) {
  const box = (await grip(id).boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + by / 2, y, { steps: 4 });
  await page.mouse.move(x + by, y, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(150);
  return state();
}
const start = async () => {
  await page.evaluate('Columns.reset(); Files.go("/mnt/user/downloads", 0)');
  await page.waitForTimeout(500);
  return state();
};

await page.goto(app);
await page.waitForFunction('document.documentElement.dataset.e2e === "ready"', null, { timeout: 120000 });

const before = await start();
check('a list with its default columns does not scroll sideways', before.sideways <= 0, before);
const size = await fit('size');
check('a double click narrows the size to its content', size.width.size! < before.width.size! && !size.cut.size, [before, size]);
check('a second double click changes nothing', (await fit('size')).width.size === size.width.size, [size, await state()]);
await page.screenshot({ path: join(shots, 'size.png') });

const wide = await drag('size', 60), back = await fit('size');
check('a double click after widening goes back to the content', wide.width.size! > size.width.size! && back.width.size === size.width.size, [wide, back]);

const named = await fit('name');
check('a double click fits the name to the longest one', !named.cut.name && named.width.name !== back.width.name, [back, named]);
check('and leaves it there the second time', (await fit('name')).width.name === named.width.name, await state());
await page.screenshot({ path: join(shots, 'name.png') });

const fresh = await start();
const last = await drag('modified', -40);
check('dragging the end of the last column makes it narrower', Math.abs(fresh.width.modified! - last.width.modified! - 40) <= 4, [fresh, last]);
check('and leaves the columns before it where they are', Math.abs(fresh.width.name! - last.width.name!) <= 4 && fresh.width.size === last.width.size, [fresh, last]);
const wider = await drag('modified', 30);
check('and wider again', wider.width.modified! > last.width.modified!, [last, wider]);
const end = await fit('modified');
check('a double click fits the last column too', !end.cut.modified && (await fit('modified')).width.modified === end.width.modified, [end, await state()]);
await page.screenshot({ path: join(shots, 'last.png') });

check('no errors on the page', !errors.length, errors);
await browser.close();
console.log(failed ? `${failed} failed` : 'all in order');
process.exit(failed ? 1 : 0);
