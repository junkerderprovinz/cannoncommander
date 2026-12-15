import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SRC } from '@/testing/motionCss';

const css = readFileSync(join(SRC, 'styles', 'app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const body = (selector: string) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.trim() === selector).map((m) => m[2]).join(';');

describe('a name on a tile', () => {
  it('shows whole, wrapping onto further lines rather than ending in dots, as Explorer does', () => {
    const name = body('.gcard .t');
    expect(name).not.toMatch(/ellipsis|nowrap|line-clamp/);
    expect(name).toMatch(/overflow-wrap: anywhere/);
  });
});
