import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { withoutLayers } from '@/testing/layers';

const sheet = (path: string) => document.head.appendChild(Object.assign(document.createElement('style'), { textContent: withoutLayers(readFileSync(path, 'utf8')) }));
afterEach(() => { document.head.innerHTML = ''; document.body.innerHTML = ''; });

// A brand with a single colour mark brings it as a second svg, which only GlimStone's lit tile shows.
describe('a brand drawn in a house window', () => {
  it.each(['house-solo house-brand', 'house-tg-mark', 'house-prov-mark'])('in %s shows its mark and keeps the pointer one hidden', (cls) => {
    sheet(join(import.meta.dirname, '../../../node_modules/@glimstone/core/tokens.css'));
    sheet(join(import.meta.dirname, 'house.css'));
    document.body.innerHTML = `<span class="${cls}"><svg class="glim-mark-rest"></svg><svg class="glim-mark-hover"></svg></span>`;
    const [rest, hover] = [...document.querySelectorAll('svg')];
    expect(getComputedStyle(rest!).display).toBe('block');
    expect(getComputedStyle(hover!).display).toBe('none');
  });
});
