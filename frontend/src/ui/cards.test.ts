import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { withoutLayers } from '@/testing/layers';

afterEach(() => { document.head.innerHTML = document.body.innerHTML = ''; });

it('starts two cards side by side at the same height', () => {
  for (const path of ['../../node_modules/@glimstone/core/tokens.css', 'bk.css']) {
    const css = withoutLayers(readFileSync(join(import.meta.dirname, path), 'utf8'));
    document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
  }
  const card = '<div class="glim-subcard glim-subcard--titled"></div>';
  document.body.innerHTML = `<div class="bk-grid2">${card}${card}</div>`;
  expect(parseFloat(getComputedStyle(document.querySelectorAll('.glim-subcard')[1]!).marginTop)).toBe(0);
});
