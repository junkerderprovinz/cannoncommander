// GlimStone's house pictures, drawn as strings for v-html: the svg carries ART, each part comes in from its own depth
// and its payoff (pop, turn, draw, burst) sits on a group inside it. Things are drawn from the front in the picture
// palette, each body split on its diagonal into a lit upper left and a shaded lower right. The pieces in kit/ are the
// same ones BombVault and ArrowLoop draw from.

import './art.css';

const ART = 'glim-art glim-art-scene own-art';

export type Tone = 'accent' | 'stone' | 'ok';
export type KitName =
  | 'bin' | 'box' | 'cloud' | 'computer' | 'cylinder' | 'eye' | 'eyeoff' | 'folder' | 'key' | 'padlock' | 'play'
  | 'pointer' | 'server' | 'sheet' | 'zip';

const SOURCES = import.meta.glob<string>('./kit/*.svg', { query: '?raw', import: 'default', eager: true });

const n = (v: number) => +v.toFixed(2);

let made = 0;
// A name no other picture on the page uses, for the clips inside one drawing.
export const uid = (stem = 'art') => `${stem}${++made}`;

/** A part of a picture: one layer of the assembly, never nested in another. */
export const part = (name: string, layer: number, inner: string) =>
  `<g data-part="${name}"${layer ? ` class="glim-art-l${layer}"` : ''}>${inner}</g>`;

/** The payoff of a part, on an unclassed wrapper inside it. A small accent drifts on after it once it has landed, and a
 *  glint twinkles on a beat of its own. */
export const pop = (inner: string, after: 'idle' | 'twinkle' | false = false) =>
  `<g class="glim-art-pop${after ? ` glim-art-${after}` : ''}">${inner}</g>`;
/** A round spark that circles in place at an even speed once it has popped. */
export const orbit = (inner: string) => `<g class="glim-art-pop"><g class="glim-art-orbit">${inner}</g></g>`;

/** The whole picture, in the box it is drawn in. */
export const picture = (box: readonly number[], inner: string, cls = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}" class="${ART}${cls ? ` ${cls}` : ''}" aria-hidden="true" focusable="false">${inner}</svg>`;

/** A small mark in the picture palette, for a piece that flies over the page rather than assembling. */
export const mark = (box: readonly number[], inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}" class="glim-art own-art" aria-hidden="true" focusable="false">${inner}</svg>`;

// The lit half of a rounded rectangle: the part above its diagonal from the top right corner to the bottom left one,
// which crosses both corners' arcs.
function litHalf(x: number, y: number, w: number, h: number, rx: number): string {
  const r = Math.min(rx, w / 2, h / 2);
  if (r <= 0) return `M${x} ${y}H${x + w}L${x} ${y + h}Z`;
  const t = (r * (w + h - Math.sqrt(2 * w * h))) / (w * w + h * h);
  return `M${n(x + w - t * w)} ${n(y + t * h)}A${r} ${r} 0 0 0 ${n(x + w - r)} ${y}H${n(x + r)}A${r} ${r} 0 0 0 ${x} ${n(y + r)}`
    + `V${n(y + h - r)}A${r} ${r} 0 0 0 ${n(x + t * w)} ${n(y + h - t * h)}Z`;
}

const fill = (role: string) => `class="glim-art-fill-${role}"`;

/** A body: a rounded rectangle in a tone, its lower right half in the tone's shade. */
export const body = (x: number, y: number, w: number, h: number, r: number, tone: Tone = 'stone') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${fill(`${tone}-shade`)}/><path d="${litHalf(x, y, w, h, r)}" ${fill(tone)}/>`;

/** A round body, lit on its upper left half. */
export function disc(cx: number, cy: number, r: number, tone: Tone = 'stone') {
  const k = r / Math.SQRT2;
  return `<circle cx="${cx}" cy="${cy}" r="${r}" ${fill(`${tone}-shade`)}/>`
    + `<path d="M${n(cx - k)} ${n(cy + k)}A${r} ${r} 0 0 1 ${n(cx + k)} ${n(cy - k)}Z" ${fill(tone)}/>`;
}

/** Any outline as a body: in the shade, lit above the diagonal of its box and clipped to the outline. */
export function shape(d: string, box: readonly [number, number, number, number], tone: Tone = 'stone', id = uid('lit')) {
  const [x, y, w, h] = box;
  return `<clipPath id="${id}"><path d="${d}"/></clipPath><path d="${d}" ${fill(`${tone}-shade`)}/>`
    + `<path d="M${x} ${y}H${x + w}L${x} ${y + h}Z" clip-path="url(#${id})" ${fill(tone)}/>`;
}

/** A flat rectangle or circle in one role, for openings and small marks. */
export const rect = (x: number, y: number, w: number, h: number, r: number, role: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${fill(role)}/>`;
export const dot = (cx: number, cy: number, r: number, role: string) => `<circle cx="${cx}" cy="${cy}" r="${r}" ${fill(role)}/>`;

/** A ring of width `w` around a circle of radius `r`, drawn as a fill so it has no line of its own. */
export function rim(cx: number, cy: number, r: number, w: number, role: string) {
  const circle = (q: number) => `M${n(cx - q)} ${cy}a${n(q)} ${n(q)} 0 1 0 ${n(2 * q)} 0a${n(q)} ${n(q)} 0 1 0 ${n(-2 * q)} 0Z`;
  return `<path d="${circle(r + w / 2)}${circle(r - w / 2)}" fill-rule="evenodd" ${fill(role)}/>`;
}

/** A band of width `w` along a circle from one angle to another, clockwise in degrees with round ends, as a fill. */
export function arc(cx: number, cy: number, r: number, w: number, from: number, to: number, role: string) {
  const at = (q: number, deg: number) => `${n(cx + q * Math.cos((deg * Math.PI) / 180))} ${n(cy + q * Math.sin((deg * Math.PI) / 180))}`;
  const out = r + w / 2, inn = r - w / 2, cap = n(w / 2), large = to - from > 180 ? 1 : 0;
  return `<path d="M${at(out, from)}A${n(out)} ${n(out)} 0 ${large} 1 ${at(out, to)}A${cap} ${cap} 0 0 1 ${at(inn, to)}`
    + `A${n(inn)} ${n(inn)} 0 ${large} 0 ${at(inn, from)}A${cap} ${cap} 0 0 1 ${at(out, from)}Z" ${fill(role)}/>`;
}

/** A four-pointed glint by its middle, as GlimStone's safe throws them. */
export const glint = (x: number, y: number, r: number, role = 'accent') =>
  `<path d="M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z" ${fill(role)}/>`;

/** A plus by its middle, with arms a third of its width, as GlimStone's empty server has it. */
export function plus(x: number, y: number, size = 26) {
  const a = size / 2, b = size / 6;
  const d = `M${x - b} ${y - a}H${x + b}V${y - b}H${x + a}V${y + b}H${x + b}V${y + a}H${x - b}V${y + b}H${x - a}V${y - b}H${x - b}Z`;
  return shape(d, [x - a, y - a, size, size], 'accent');
}

interface Piece { box: number[]; groups: [string, string][]; defs: string }
const pieces = new Map<string, Piece>();

function read(name: KitName): Piece {
  const known = pieces.get(name);
  if (known) return known;
  const svg = new DOMParser().parseFromString(SOURCES[`./kit/${name}.svg`]!, 'image/svg+xml').documentElement;
  const text = (el: Element) => new XMLSerializer().serializeToString(el).replace(/ xmlns="[^"]*"/g, '');
  const made = {
    box: svg.getAttribute('viewBox')!.split(' ').map(Number),
    defs: [...svg.querySelectorAll(':scope > defs')].map(text).join(''),
    groups: [...svg.querySelectorAll(':scope > [data-kit]')].map((g) => [g.getAttribute('data-kit')!, text(g)] as [string, string]),
  };
  pieces.set(name, made);
  return made;
}

/** A piece of the kit centred on x, y and `width` wide, whole or only its named groups. It is a group rather than a
 *  nested svg, since Firefox misplaces the box of a nested svg and a pop or turn would swing about that box. */
export function kit(name: KitName, x: number, y: number, width: number, only?: readonly string[]) {
  const { box, groups, defs } = read(name);
  const scale = width / box[2]!;
  const height = box[3]! * scale;
  const inner = defs + groups.filter(([g]) => !only || only.includes(g)).map(([, s]) => s).join('');
  return `<g transform="translate(${n(x - width / 2)} ${n(y - height / 2)}) scale(${+scale.toFixed(4)}) translate(${-box[0]!} ${-box[1]!})">`
    + `${inner.replaceAll('__ID__', uid('kit'))}</g>`;
}
