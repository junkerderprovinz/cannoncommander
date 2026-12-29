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

describe('a name in the list view', () => {
  it('sets the width of its column, up to the width of the panel', () => {
    expect(body('.list.view-list')).toMatch(/grid-auto-columns: max-content;.*container-type: inline-size/);
    expect(body('.view-list .row.fitem')).toMatch(/min-width: min\(12rem, 100cqi\); max-width: 100cqi/);
  });
});
