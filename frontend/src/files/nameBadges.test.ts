import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ACCENTS, contrastRatio } from '@glimstone/core';
import { describe, expect, it } from 'vitest';
import { SRC } from '@/testing/motionCss';
import { stoneOf } from '@glimstone/core/oklab';

const source = (file: string) => readFileSync(join(SRC, file), 'utf8');
const pill = (file: string, inner: RegExp) => source(file).match(new RegExp(`<Pill\\b[^>]*>(?=[^<]*${inner.source})`))?.[0] ?? '';
const rules = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.css'))
  .flatMap((file) => [...source(file).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ file, selector: m[1]!.trim(), body: m[2]! })));
const grounds = rules.filter((r) => /\.u-cache\b|\.glim-pill\.tag\b/.test(r.selector) && /background/.test(r.body));

const tokens = readFileSync(join(SRC, '..', 'node_modules', '@glimstone', 'core', 'tokens.css'), 'utf8');
// Each stone step is a lightness with a capped share of the tone's chroma, one for the light and one for the dark ramp.
// CannonCommander sets no tone, so the tone is the accent at strength 1.
const STEP = String.raw`oklch\(from var\(--tone\) ([\d.]+) calc\(min\(calc\(c \* ([\d.]+)\), ([\d.]+)\) \* var\(--tone-strength\)\) h\)`;
const steps = (token: string) => [...tokens.matchAll(new RegExp(String.raw`${token}: light-dark\(${STEP}, ${STEP}\)`, 'g'))]
  .map((m) => [m.slice(1, 4).map(Number), m.slice(4, 7).map(Number)] as const);
const paint = (accent: string, [l, share, cap]: number[]) => stoneOf(accent, l!, share!, cap!);

describe('the badges beside a name', () => {
  it('draw the archive bit in the neutral pill', () => {
    const archive = pill('files/ListItem.vue', /files\.archive/);
    expect(archive).toMatch(/v-if="k\.archive"/);
    expect(archive).not.toMatch(/tone=/);
  });

  it('draw a file waiting for the mover in the neutral pill', () => {
    const cache = pill('features/unraid/CacheBadge.vue', /pool === 'cache'/);
    expect(cache).toMatch(/class="u-cache"/);
    expect(cache).not.toMatch(/tone=/);
  });

  it('draw tags in the neutral pill', () => {
    expect(pill('features/labels/Marks.vue', /#\{\{ tag \}\}/)).not.toMatch(/tone=/);
  });

  it('get no ground of their own over the pill', () => {
    expect(grounds.map((r) => `${r.file}: ${r.selector}`)).toEqual([]);
  });

  it('sit on the third surface in the light theme and on the second in the dark one', () => {
    const name = rules.find((r) => r.file.endsWith('app.css') && r.selector === '.name' && /--pill-ground/.test(r.body));
    expect(name?.body).toMatch(/--pill-ground: light-dark\(var\(--stone-surface3\), var\(--stone-surface2\)\)/);
  });

  it('keep their words at 4.5:1 on that ground in every theme', () => {
    const ink = steps('--stone-text-sub'), light = steps('--stone-surface3'), dark = steps('--stone-surface2');
    expect(ink.length && light.length && dark.length).toBeTruthy();
    for (const { hex } of ACCENTS) {
      for (const [inkLight, inkDark] of ink) {
        for (const [ground] of light) expect(contrastRatio(paint(hex, inkLight), paint(hex, ground)), `${hex} light`).toBeGreaterThanOrEqual(4.5);
        for (const [, ground] of dark) expect(contrastRatio(paint(hex, inkDark), paint(hex, ground)), `${hex} dark`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
