import { describe, expect, it } from 'vitest';
import { fit, grown, moved, resized } from './state';

const screen = { x: 0, y: 0, w: 1600, h: 1000 };

describe('the quick look window', () => {
  it('takes the picture\'s shape at the size it was given, around the same middle', () => {
    const b = fit({ x: 400, y: 200, w: 600, h: 600 }, 2, screen);
    expect(b.w / b.h).toBeCloseTo(2);
    expect(b.w * b.h).toBeCloseTo(360000);
    expect(b.x + b.w / 2).toBeCloseTo(700);
    expect(b.y + b.h / 2).toBeCloseTo(500);
  });

  it('grows toward a large picture\'s own size, up to most of the screen', () => {
    const b = fit({ x: 400, y: 200, w: 600, h: 600 }, 2, screen, { w: 4000, h: 2000 });
    expect(b.w).toBeCloseTo(1440);
    expect(b.h).toBeCloseTo(720);
  });

  it('grows no further than the picture\'s own size', () => {
    const b = fit({ x: 400, y: 200, w: 600, h: 600 }, 2, screen, { w: 1000, h: 500 });
    expect(b.w).toBeCloseTo(1000);
    expect(b.h).toBeCloseTo(500);
  });

  it('keeps the size it was given for a picture smaller than that', () => {
    const b = fit({ x: 400, y: 200, w: 600, h: 600 }, 2, screen, { w: 300, h: 150 });
    expect(b.w * b.h).toBeCloseTo(360000);
  });

  it('shrinks a picture that would not fit on the screen and keeps its shape', () => {
    const b = fit({ x: 0, y: 0, w: 900, h: 900 }, 1 / 3, screen);
    expect(b.h).toBeCloseTo(1000);
    expect(b.w).toBeCloseTo(1000 / 3);
    expect(b.y).toBe(0);
  });

  it('keeps the picture\'s shape when pulled at a corner', () => {
    const b = resized({ x: 100, y: 100, w: 400, h: 200 }, 'se', 200, 10, 2, screen);
    expect(b).toEqual({ x: 100, y: 100, w: 600, h: 300 });
  });

  it('holds the opposite edge still when pulled at the left', () => {
    const b = resized({ x: 300, y: 100, w: 400, h: 200 }, 'w', -100, 0, 2, screen);
    expect(b.x + b.w).toBe(700);
    expect(b).toMatchObject({ w: 500, h: 250 });
  });

  it('follows the pointer freely for a file without a shape of its own', () => {
    expect(resized({ x: 100, y: 100, w: 400, h: 300 }, 'ne', 50, -40, 0, screen)).toEqual({ x: 100, y: 60, w: 450, h: 340 });
  });

  it('never gets smaller than a usable window', () => {
    const b = resized({ x: 100, y: 100, w: 400, h: 300 }, 'se', -1000, -1000, 0, screen);
    expect(b.w).toBeGreaterThanOrEqual(160);
    expect(b.h).toBeGreaterThanOrEqual(160);
  });

  it('moves anywhere on the screen but not off it', () => {
    expect(moved({ x: 100, y: 100, w: 400, h: 300 }, 900, 500, screen)).toEqual({ x: 1000, y: 600, w: 400, h: 300 });
    expect(moved({ x: 100, y: 100, w: 400, h: 300 }, 5000, -5000, { ...screen, y: 40, h: 960 })).toEqual({ x: 1200, y: 40, w: 400, h: 300 });
  });

  it('takes the height its content needs for a file without a shape of its own, around the same middle', () => {
    expect(grown({ x: 100, y: 300, w: 400, h: 300 }, 520, screen)).toEqual({ x: 100, y: 190, w: 400, h: 520 });
  });

  it('gets no smaller than a usable window for a short content', () => {
    expect(grown({ x: 100, y: 100, w: 400, h: 300 }, 40, screen).h).toBe(160);
  });

  it('stops at the screen for a content taller than it, and moves up to stay on it', () => {
    expect(grown({ x: 100, y: 600, w: 400, h: 300 }, 1400, screen)).toEqual({ x: 100, y: 0, w: 400, h: 1000 });
  });
});
