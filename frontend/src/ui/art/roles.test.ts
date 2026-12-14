import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = join(__dirname, '..', '..');
const sources = readdirSync(src, { recursive: true, encoding: 'utf8' }).map((f) => join(src, f));
const read = (match: RegExp) => sources.filter((f) => match.test(f) && !f.endsWith('.test.ts')).map((f) => readFileSync(f, 'utf8'));

const styles = read(/\.css$/).join('\n');
const used = new Set(read(/\.(ts|vue|svg)$/).flatMap((text) => [...text.matchAll(/glim-art-fill-([a-z]+(?:-shade)?)/g)].map((m) => m[1])));

describe('the colours of the app pictures', () => {
  it.each([...used].sort())('gives the role %s a fill', (role) => {
    expect(styles).toMatch(new RegExp(`\\.glim-art-fill-${role}\\s*\\{[^}]*fill:`));
  });

  it('defines the deep tone the sketches are drawn in', () => {
    expect(styles).toMatch(/--art-deep\s*:/);
  });
});
