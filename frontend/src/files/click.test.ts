import { beforeEach, describe, expect, it } from 'vitest';
import { prefs } from '@/core/prefs';
import { newTab } from '@/stores/panels';
import { markByClick } from './click';
import type { Entry } from './entries';

const list = ['..', 'a.txt', 'b.txt', 'c.txt'].map((name) => ({ name, up: name === '..' }) as Entry);
const plain = { shift: false, ctrl: false };
const ctrl = { shift: false, ctrl: true };

describe('a click on a row', () => {
  beforeEach(() => { prefs.clickSelect = false; });

  it('keeps the row picked by the click before when Ctrl adds the next one', () => {
    const tab = newTab('/C');
    markByClick(tab, list, 1, plain, false);
    tab.cursor = 1;
    markByClick(tab, list, 2, ctrl, true);
    expect([...tab.marked]).toEqual(['a.txt', 'b.txt']);
  });

  it('marks only the clicked row with Ctrl when the cursor was not picked by a click', () => {
    const tab = newTab('/C');
    tab.cursor = 1;
    markByClick(tab, list, 2, ctrl, false);
    expect([...tab.marked]).toEqual(['b.txt']);
  });

  it('takes a row out again on a second Ctrl click', () => {
    const tab = newTab('/C');
    tab.marked = new Set(['a.txt', 'b.txt']);
    tab.cursor = 2;
    markByClick(tab, list, 2, ctrl, true);
    expect([...tab.marked]).toEqual(['a.txt']);
  });

  it('never marks the entry for the folder above', () => {
    const tab = newTab('/C');
    tab.cursor = 0;
    markByClick(tab, list, 2, ctrl, true);
    expect([...tab.marked]).toEqual(['b.txt']);
  });

  it('marks the clicked row alone when a click selects', () => {
    prefs.clickSelect = true;
    const tab = newTab('/C');
    tab.marked = new Set(['a.txt']);
    markByClick(tab, list, 3, plain, false);
    expect([...tab.marked]).toEqual(['c.txt']);
  });

  it('marks the rows between the cursor and the click with Shift', () => {
    const tab = newTab('/C');
    tab.cursor = 1;
    markByClick(tab, list, 3, { shift: true, ctrl: false }, true);
    expect([...tab.marked]).toEqual(['a.txt', 'b.txt', 'c.txt']);
  });
});
