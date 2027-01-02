import { afterAll } from 'vitest';

// jsdom lays nothing out and leaves out the calls that scroll, which pages make
// to keep the picked row or tile in sight. The tests that run in node have no
// elements at all.
if (typeof Element !== 'undefined') {
  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.scrollTo ??= () => {};
  // GlimStone waits for a closing window's leave animations, which jsdom never runs.
  Element.prototype.getAnimations ??= () => [];
  // Its panels open in the browser's top layer, which jsdom does not have.
  HTMLElement.prototype.showPopover ??= () => {};
  HTMLElement.prototype.hidePopover ??= () => {};
}

// GlimStone's selectors, README buttons and path fields measure themselves
// through a ResizeObserver, which jsdom does not have.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Features start intervals that last as long as the page. In a test the page ends with
// the file, and an interval left behind would fire into the next file without a document.
const intervals: ReturnType<typeof setInterval>[] = [];
const every = globalThis.setInterval;
globalThis.setInterval = ((...args: Parameters<typeof setInterval>) => {
  const id = every(...args);
  intervals.push(id);
  return id;
}) as typeof setInterval;
afterAll(() => intervals.forEach(clearInterval));
