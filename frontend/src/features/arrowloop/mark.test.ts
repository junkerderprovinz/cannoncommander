import { describe, expect, it } from 'vitest';
import { ARROWLOOP_MARK } from './mark';

describe('the ArrowLoop mark', () => {
  it('carries every shape of the logo, the fletching at both ends of the arrow included', () => {
    const shapes = ARROWLOOP_MARK.svg.match(/<(path|polygon) /g) ?? [];
    expect(shapes).toHaveLength(28);
    expect(ARROWLOOP_MARK.svg).toContain('fill="#4d5054"');
  });
});
