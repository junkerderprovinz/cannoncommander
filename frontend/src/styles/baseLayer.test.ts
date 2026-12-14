import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SRC } from '@/testing/motionCss';

const css = readFileSync(join(SRC, 'styles', 'app.css'), 'utf8');

// A plain element rule outside a layer beats every GlimStone component rule, as a hover mark hidden with
// display: none showed when an unlayered svg rule drew it next to the plain mark.
describe('the plain element defaults', () => {
  it('sit in the base layer, under the components', () => {
    const start = css.indexOf('@layer base {');
    const end = css.indexOf('\n}', start);
    expect(start).toBeGreaterThan(-1);
    for (const m of css.matchAll(/(^|\n)(svg|button|input|img)\s*[,{]/g)) {
      expect(m.index! > start && m.index! < end, m[0].trim()).toBe(true);
    }
  });
});
