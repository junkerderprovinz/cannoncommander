import { beforeEach, describe, expect, it } from 'vitest';
import { SIGN_IN_MARK, storedScene, storeScene } from './picture';

beforeEach(() => localStorage.clear());

describe('the picture on the sign-in page', () => {
  it('is the particles until somebody picks another', () => {
    expect(storedScene()).toBe('grains');
  });

  it('is the one picked in this browser', () => {
    storeScene('paper');
    expect(storedScene()).toBe('paper');
  });

  it('falls back to the particles on a name it does not know', () => {
    storeScene('marble' as never);
    expect(storedScene()).toBe('grains');
  });

  it('lays the cannons on the ship and the balls on the cannons', () => {
    const root = new DOMParser().parseFromString(SIGN_IN_MARK.svg, 'image/svg+xml');
    expect([...root.querySelectorAll('#kannonen > g')].map((g) => g.getAttribute('data-sheet'))).toEqual(['1', '2', '1', '2']);
    expect(root.querySelectorAll('[data-sheet]')).toHaveLength(4);
  });
});
