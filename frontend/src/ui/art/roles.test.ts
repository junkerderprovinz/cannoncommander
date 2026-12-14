import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { glimstoneTokens } from '@/testing/motionCss';

const src = join(__dirname, '..', '..');
const sources = readdirSync(src, { recursive: true, encoding: 'utf8' }).map((f) => join(src, f));
const read = (match: RegExp) => sources.filter((f) => match.test(f) && !f.endsWith('.test.ts')).map((f) => readFileSync(f, 'utf8'));

// The pictures draw with GlimStone's classes and the few the app adds, so a class neither defines leaves a part unpainted.
const styles = glimstoneTokens() + read(/\.css$/).join('\n');
const named = read(/\.(ts|vue|svg)$/).flatMap((text) => [...text.matchAll(/glim-art-[a-z0-9]+(?:-[a-z0-9]+)*/g)].map((m) => m[0]));
const used = new Set(named.filter((name) => !/^glim-art-(fill|stroke|l)$/.test(name)));
const fills = [...used].filter((name) => name.startsWith('glim-art-fill-'));

describe('the classes of the app pictures', () => {
  it.each([...used].sort())('finds %s defined', (name) => {
    expect(styles).toMatch(new RegExp(`\\.${name}(?![\\w-])`));
  });

  it.each(fills.sort())('gives %s a fill', (name) => {
    expect(styles).toMatch(new RegExp(`\\.${name}\\s*\\{[^}]*fill:`));
  });

  it('defines the deep tone the sketches are drawn in', () => {
    expect(styles).toMatch(/--art-deep\s*:/);
  });
});
