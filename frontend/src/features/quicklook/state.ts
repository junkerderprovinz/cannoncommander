import { reactive } from 'vue';

// windowed is set where the desktop app shows the quick look in a window of its own instead of in the page.
export const look = reactive({ open: false, windowed: false });

// A place on the screen in pixels: the window, or the room it may take.
export interface Box { x: number; y: number; w: number; h: number }
export type Edge = 'n' | 'e' | 's' | 'w' | 'ne' | 'se' | 'sw' | 'nw';
export const EDGES: Edge[] = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'];
const MIN = 160;
// The share of the screen a large file takes by itself.
const ROOM = 0.9;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function within(b: Box, room: Box): Box {
  const w = Math.min(b.w, room.w), h = Math.min(b.h, room.h);
  return { x: clamp(b.x, room.x, room.x + room.w - w), y: clamp(b.y, room.y, room.y + room.h - h), w, h };
}

// The ratio is width over height. Fitting from the size someone chose, instead of from the last picture's box,
// keeps a tall picture from shrinking every wide one after it. A file larger than that grows toward its own size, as
// far as most of the screen.
export function fit(b: Box, ratio: number, room: Box, size?: { w: number; h: number }): Box {
  const area = Math.sqrt(b.w * b.h);
  let w = area * Math.sqrt(ratio), h = area / Math.sqrt(ratio);
  const grow = size?.w ? Math.max(1, Math.min(size.w / w, (room.w * ROOM) / w, (room.h * ROOM) / h)) : 1;
  const k = Math.min(grow, room.w / w, room.h / h);
  w *= k;
  h *= k;
  return within({ x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h }, room);
}

// A file without a shape of its own, such as a song or a document, takes the height its content needs, so it scrolls
// only when the content is taller than the room.
export const grown = (b: Box, need: number, room: Box) => {
  const h = Math.max(MIN, need);
  return within({ ...b, y: b.y + (b.h - h) / 2, h }, room);
};

// A song's square cover takes the height chosen for the window, less what goes below it, and the window narrows to it
// around the same middle.
export function covered(b: Box, beside: number, below: number, room: Box): Box {
  const side = Math.min(Math.max(MIN - beside, Math.min(b.h, room.h) - below), room.w - beside);
  const w = side + beside, h = side + below;
  return within({ x: b.x + (b.w - w) / 2, y: b.y + (b.h - h) / 2, w, h }, room);
}

// A ratio of 0 resizes freely. Pulled at a corner, the axis that moved further leads.
export function resized(b: Box, edge: Edge, dx: number, dy: number, ratio: number, room: Box): Box {
  let w = b.w + (edge.includes('e') ? dx : edge.includes('w') ? -dx : 0);
  let h = b.h + (edge.includes('s') ? dy : edge.includes('n') ? -dy : 0);
  w = Math.max(MIN, w);
  h = Math.max(MIN, h);
  if (ratio) {
    const byWidth = edge === 'e' || edge === 'w' || (edge.length === 2 && Math.abs(w / b.w - 1) >= Math.abs(h / b.h - 1));
    if (byWidth) h = w / ratio;
    else w = h * ratio;
    const k = Math.min(1, room.w / w, room.h / h);
    w *= k;
    h *= k;
  }
  const x = edge.includes('w') ? b.x + b.w - w : edge.includes('e') ? b.x : b.x + (b.w - w) / 2;
  const y = edge.includes('n') ? b.y + b.h - h : edge.includes('s') ? b.y : b.y + (b.h - h) / 2;
  return within({ x, y, w, h }, room);
}

export const moved = (b: Box, dx: number, dy: number, room: Box) => within({ ...b, x: b.x + dx, y: b.y + dy }, room);
