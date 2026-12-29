import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const css = readFileSync(resolve(__dirname, 'house.css'), 'utf8');

describe('the width of a house window', () => {
  afterEach(() => { document.head.innerHTML = document.body.innerHTML = ''; });

  // A part that is only as wide as its text collapses to nothing once its inline size is contained.
  it('leaves a checkbox as wide as its label', () => {
    document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
    document.body.innerHTML = '<div class="house-main"><button class="glim-checkbox"></button><p class="house-list"></p></div>';
    const contain = (sel: string) => getComputedStyle(document.querySelector(sel)!).getPropertyValue('contain');
    expect(contain('.house-list')).toBe('inline-size');
    expect(contain('.glim-checkbox')).not.toBe('inline-size');
  });
});
