import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = join(__dirname, '..');

function vueFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return vueFiles(p);
    return e.name.endsWith('.vue') ? [p] : [];
  });
}

// GlimStone's rule 38: a More button stands on a fill like the buttons
// beside it, since a bare glyph among them hardly reads as a button.
describe('More buttons', () => {
  it('are filled buttons that follow the label engine, never a bare glyph', () => {
    const bare = vueFiles(src).flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/<IconButton\b[^>]*IconMore[^>]*>/g)].map((m) => `${relative(src, f)}: ${m[0]}`),
    );
    expect(bare).toEqual([]);
  });
});
