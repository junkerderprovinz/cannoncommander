import { describe, expect, it } from 'vitest';
import { entranceDue } from './entrance';

describe('the rows coming in', () => {
  it('come in one after another only in the first folder after the start', () => {
    expect(entranceDue()).toBe(true);
    expect(entranceDue()).toBe(false);
    expect(entranceDue()).toBe(false);
  });
});
