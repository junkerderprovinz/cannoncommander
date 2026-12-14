// The pictures of the house windows, drawn from the house kit: every symbol in the picture palette, lit on its upper
// left half, standing on nothing. A route window shows its two ends apart and the sheets travel between them in HTML,
// so the travel and the progress can be one thing.
import { body, disc, dot, glint, kit, part, picture, pop, rect, rim, shape, type Tone, uid } from '@/ui/art/art';
import { person as bust } from '@/ui/art/empty';

const BOX = [0, 0, 120, 96] as const;

// A mark on a small disc in the corner of a picture: the verdict a picture carries.
function badge(cx: number, cy: number, r: number, mark: 'tick' | 'cross' | 'bang' | 'minus' | 'equal' | 'plus' | 'arrow' | 'out', tone: 'ok' | 'accent' | 'stone' = 'accent') {
  const w = r * 0.24;
  const line = (d: string) => `<path d="${d}" fill="none" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" class="glim-art-stroke-cut"/>`;
  const q = r * 0.42;
  const marks = {
    tick: line(`M${cx - q} ${cy + 0.5}L${cx - q * 0.25} ${cy + q * 0.8}L${cx + q} ${cy - q * 0.7}`),
    cross: line(`M${cx - q} ${cy - q}L${cx + q} ${cy + q}M${cx + q} ${cy - q}L${cx - q} ${cy + q}`),
    bang: line(`M${cx} ${cy - q * 1.1}V${cy + q * 0.2}`) + `<circle cx="${cx}" cy="${cy + q * 0.95}" r="${w * 0.62}" class="glim-art-fill-cut"/>`,
    minus: line(`M${cx - q} ${cy}H${cx + q}`),
    equal: line(`M${cx - q} ${cy - q * 0.4}H${cx + q}M${cx - q} ${cy + q * 0.4}H${cx + q}`),
    plus: line(`M${cx - q} ${cy}H${cx + q}M${cx} ${cy - q}V${cy + q}`),
    arrow: line(`M${cx - q} ${cy}H${cx + q}M${cx + q * 0.2} ${cy - q * 0.75}L${cx + q} ${cy}L${cx + q * 0.2} ${cy + q * 0.75}`),
    out: line(`M${cx - q * 0.7} ${cy + q * 0.7}L${cx + q * 0.7} ${cy - q * 0.7}M${cx - q * 0.15} ${cy - q * 0.7}H${cx + q * 0.7}V${cy + q * 0.15}`),
  };
  return `<g class="dg-badge${tone === 'accent' ? ' dg-badge--alarm' : ''}">${disc(cx, cy, r, tone)}${marks[mark]}</g>`;
}

// The share mark: one node that hands on to two, the joins as solid bars under the nodes.
function shareMark(cx: number, cy: number, s: number) {
  const from = [cx - s * 0.3, cy] as const;
  const to = [[cx + s * 0.28, cy - s * 0.26], [cx + s * 0.28, cy + s * 0.26]] as const;
  const bar = ([x, y]: readonly [number, number]) => {
    const len = Math.hypot(x - from[0], y - from[1]), a = (Math.atan2(y - from[1], x - from[0]) * 180) / Math.PI, w = s * 0.09;
    return `<g transform="translate(${from[0]} ${from[1]}) rotate(${a.toFixed(2)})">${body(0, -w / 2, len, w, w / 2, 'stone')}</g>`;
  };
  return part('joins', 1, bar(to[0]) + bar(to[1]))
    + part('hub', 2, pop(disc(from[0], from[1], s * 0.16, 'accent')))
    + part('top', 3, pop(disc(to[0][0], to[0][1], s * 0.13, 'stone'), 'idle'))
    + part('bottom', 4, pop(disc(to[1][0], to[1][1], s * 0.13, 'stone'), 'idle'));
}

const sheets = (n: number) => {
  const k = Math.min(n, 3);
  let s = '';
  for (let i = k - 1; i >= 0; i--) s += part(`sheet${i}`, 3 - i, kit('sheet', 52 + i * 9, 50 - i * 5, 50));
  return s;
};

// A pencil, as a body from the front: lit shaft, a sharpened point and an eraser end.
function pencil(x: number, y: number, len: number, angle: number) {
  const w = len * 0.2;
  const d = `M0 ${-w / 2}H${len * 0.78}L${len} 0L${len * 0.78} ${w / 2}H0Z`;
  return `<g transform="translate(${x} ${y}) rotate(${angle})">${shape(d, [0, -w / 2, len, w], 'accent')}`
    + `${rect(-len * 0.14, -w / 2, len * 0.16, w, w * 0.3, 'stone-shade')}<path d="M${len * 0.9} ${-w * 0.2}L${len} 0L${len * 0.9} ${w * 0.2}Z" class="glim-art-fill-deep"/></g>`;
}

// A shield, for a check that guards something.
const shield = (cx: number, cy: number, h: number) => {
  const w = h * 0.82;
  const d = `M${cx} ${cy - h / 2}L${cx + w / 2} ${cy - h * 0.32}V${cy}Q${cx + w / 2} ${cy + h * 0.34} ${cx} ${cy + h / 2}Q${cx - w / 2} ${cy + h * 0.34} ${cx - w / 2} ${cy}V${cy - h * 0.32}Z`;
  return shape(d, [cx - w / 2, cy - h / 2, w, h], 'accent');
};

// Two arcs chasing each other, as a restart turns.
function turn(cx: number, cy: number, r: number) {
  const id = uid('turn');
  const arcPath = (a0: number, a1: number) => {
    const p = (a: number, q: number) => `${(cx + q * Math.cos((a * Math.PI) / 180)).toFixed(2)} ${(cy + q * Math.sin((a * Math.PI) / 180)).toFixed(2)}`;
    const w = r * 0.16;
    return `M${p(a0, r + w)}A${r + w} ${r + w} 0 0 1 ${p(a1, r + w)}L${p(a1 + 14, r)}L${p(a1, r - w)}A${r - w} ${r - w} 0 0 0 ${p(a0, r - w)}Z`;
  };
  return `<g class="glim-art-turn" id="${id}"><path d="${arcPath(200, 320)}" class="glim-art-fill-accent"/><path d="${arcPath(20, 140)}" class="glim-art-fill-accent-shade"/></g>`;
}

// The kit draws the key level, and every picture leans it the same way.
const key = (cx: number, cy: number, w: number) => `<g transform="rotate(-24 ${cx} ${cy})">${kit('key', cx, cy, w)}</g>`;

// An app window: a body with a lit title bar and two lines of content, for CannonCommander itself.
function appWindow(cx: number, cy: number, w: number) {
  const h = w * 0.72, x = cx - w / 2, y = cy - h / 2;
  return body(x, y, w, h, w * 0.1, 'stone') + rect(x + w * 0.1, y + h * 0.12, w * 0.8, h * 0.16, h * 0.08, 'accent')
    + rect(x + w * 0.12, y + h * 0.46, w * 0.52, h * 0.1, h * 0.05, 'detail') + rect(x + w * 0.12, y + h * 0.66, w * 0.36, h * 0.1, h * 0.05, 'detail');
}

// A phone standing upright: a tall body with its dark screen and a button below it.
function phone(cx: number, cy: number, h: number) {
  const w = h * 0.56, x = cx - w / 2, y = cy - h / 2;
  return body(x, y, w, h, w * 0.18, 'stone') + rect(x + w * 0.12, y + h * 0.1, w * 0.76, h * 0.72, w * 0.08, 'deep')
    + rect(cx - w * 0.14, y + h * 0.87, w * 0.28, h * 0.05, h * 0.025, 'detail');
}

// A link: two rounded rings through each other.
function chain(cx: number, cy: number, s: number) {
  const ring = (x: number, a: number) => `<rect x="${x - s * 0.5}" y="${cy - s * 0.22}" width="${s}" height="${s * 0.44}" rx="${s * 0.22}" fill="none" stroke-width="${s * 0.14}" transform="rotate(${a} ${x} ${cy})" class="glim-art-stroke-accent"/>`;
  return ring(cx - s * 0.32, -28) + ring(cx + s * 0.32, -28);
}

// A person from the front: a round head over rounded shoulders.
function person(cx: number, cy: number, h: number, tone: Tone = 'stone') {
  const r = h * 0.22, w = h * 0.78, top = cy + h * 0.02, bottom = cy + h / 2;
  const d = `M${cx - w / 2} ${bottom}V${top + w * 0.3}Q${cx - w / 2} ${top} ${cx} ${top}Q${cx + w / 2} ${top} ${cx + w / 2} ${top + w * 0.3}V${bottom}Z`;
  return shape(d, [cx - w / 2, top, w, bottom - top], tone) + disc(cx, cy - h / 2 + r, r, tone);
}

// A broad arrow, pointing right before it is turned, for what goes out or comes in.
function arrow(cx: number, cy: number, len: number, angle = 0) {
  const w = len * 0.3, head = len * 0.45, x = -len / 2;
  const d = `M${x} ${-w / 2}H${len / 2 - head}V${-w}L${len / 2} 0L${len / 2 - head} ${w}V${w / 2}H${x}Z`;
  return `<g transform="translate(${cx} ${cy}) rotate(${angle})">${shape(d, [x, -w, len, 2 * w], 'accent')}</g>`;
}

// A label tag: a card with a pointed end and the hole its string goes through.
function tag(cx: number, cy: number, w: number) {
  const h = w * 0.56, x = cx - w / 2, y = cy - h / 2, p = h * 0.5, r = h * 0.18;
  const d = `M${x + p} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + p}L${x} ${cy}Z`;
  return shape(d, [x, y, w, h], 'accent') + dot(x + p * 0.85, cy, h * 0.11, 'deep');
}

// A list from the front: a body with a lit head row and rows under three columns.
function table(cx: number, cy: number, w: number) {
  const h = w * 0.7, x = cx - w / 2, y = cy - h / 2, pad = w * 0.08, col = (w - pad * 4) / 3;
  let rows = '';
  for (let c = 0; c < 3; c++) {
    const cx0 = x + pad + c * (col + pad);
    rows += rect(cx0, y + h * 0.14, col, h * 0.13, h * 0.06, c === 1 ? 'accent' : 'stone-shade');
    for (let r = 0; r < 3; r++) rows += rect(cx0, y + h * (0.4 + r * 0.17), col * (c === 1 ? 0.8 : 0.95 - r * 0.15), h * 0.08, h * 0.04, 'detail');
  }
  return body(x, y, w, h, w * 0.08, 'stone') + rows;
}

// A magnifying glass: a lit ring on a handle that leans to the lower right.
function lens(cx: number, cy: number, r: number) {
  const w = r * 0.42, len = r * 1.25;
  return `<g transform="translate(${cx + r * 0.62} ${cy + r * 0.62}) rotate(45)">${body(0, -w / 2, len, w, w / 2, 'stone')}</g>` + rim(cx, cy, r, r * 0.34, 'accent');
}

// A bookmark ribbon with a notch at its foot, as it hangs out of a folder.
function ribbon(x: number, y: number, w: number, h: number) {
  const d = `M${x} ${y}H${x + w}V${y + h}L${x + w / 2} ${y + h - w * 0.45}L${x} ${y + h}Z`;
  return shape(d, [x, y, w, h], 'stone');
}

// A page of text with one of its lines lit, as the cursor would land on it.
function page(cx: number, cy: number) {
  const w = 60, h = w * (206 / 160), x = cx - w / 2, y = cy - h / 2;
  let lines = '';
  [0.62, 0.48, 0.66, 0.4, 0.56].forEach((f, i) => { if (i !== 2) lines += rect(x + w * 0.15, y + h * (0.3 + i * 0.13), w * f, 4, 2, 'detail'); });
  return part('page', 1, kit('sheet', cx, cy, w, ['sheet-body']) + lines)
    + part('line', 2, pop(rect(x + w * 0.1, y + h * 0.56 - 3, w * 0.8, 10, 5, 'accent'), 'idle'));
}

export type End = 'sheets' | 'folder' | 'bin' | 'void' | 'zip' | 'disk' | 'sheet' | 'cloud' | 'phone' | 'computer' | 'shield' | 'sums' | 'lock';

/** One end of a route, as a tile picture. */
export function end(kind: End, n = 3) {
  switch (kind) {
    case 'sheets': return picture(BOX, sheets(n));
    case 'sheet': return picture(BOX, part('sheet', 1, kit('sheet', 60, 48, 56)));
    case 'folder': return picture(BOX, part('folder', 1, kit('folder', 60, 50, 108)));
    case 'bin': return picture(BOX, part('bin-body', 1, kit('bin', 60, 50, 66, ['bin-body'])) + part('bin-lid', 2, `<g class="dg-lid">${kit('bin', 60, 50, 66, ['bin-lid'])}</g>`));
    case 'zip': return picture(BOX, part('zip', 1, kit('zip', 60, 48, 58)));
    case 'disk': return picture(BOX, part('disk', 1, kit('cylinder', 60, 48, 76)));
    case 'cloud': return picture(BOX, part('cloud', 1, kit('cloud', 60, 50, 100)));
    case 'phone': return picture(BOX, part('phone', 1, phone(60, 48, 78)));
    case 'computer': return picture(BOX, part('computer', 1, kit('computer', 60, 48, 92)));
    case 'shield': return picture(BOX, part('shield', 1, shield(60, 48, 70)));
    case 'sums': return picture(BOX, part('sheet', 1, kit('sheet', 54, 48, 56)) + part('shield', 2, pop(shield(82, 64, 34), 'idle')));
    case 'lock': return picture(BOX, part('padlock', 1, kit('padlock', 60, 50, 60)));
    case 'void': return picture(BOX, part('gone', 1, pop(badge(60, 48, 26, 'cross', 'stone'))) + part('sparks', 2, pop(glint(30, 26, 8) + glint(94, 22, 6) + glint(98, 74, 7) + glint(24, 72, 5), 'twinkle')));
  }
}

/** Where a route starts for what is picked: one folder, one sheet, or a pile of them. */
export const pile = (items: { dir?: boolean }[]) => end(items.length > 1 ? 'sheets' : items[0]?.dir ? 'folder' : 'sheet', items.length);

/** The small sheet that flies along a route. */
export const flier = () => picture([0, 0, 80, 100], part('sheet', 0, kit('sheet', 40, 50, 74)));

/** What lands on the goal once a job is through, or where it broke. */
export const seal = () => picture(BOX, part('seal', 1, pop(badge(92, 70, 22, 'tick', 'ok'))));
export const broke = () => picture(BOX, part('broke', 1, pop(badge(60, 48, 24, 'bang'))));
export const full = () => picture(BOX, part('full', 1, pop(badge(92, 70, 22, 'cross'))));

export const SCENES = ['nobin', 'purge', 'parity', 'elevate', 'unsaved', 'runprogram', 'removeremote', 'restart', 'links', 'samefile', 'connect', 'sharedone', 'conflicts',
  'purgerow', 'storeaway', 'fetchback', 'discard', 'removesource', 'removeuser', 'removegroup', 'revoke', 'purgekey', 'signout',
  'removepasskey', 'endall', 'mcpwrite', 'mcpreplace', 'gather', 'perms'] as const;
export type Scene = (typeof SCENES)[number];

// The form windows, each with a picture of what it sets up.
export const FORMS = ['pattern', 'props', 'columns', 'arrowloop', 'sharemany', 'user', 'group', 'rule', 'shareadmin', 'source', 'export', 'import', 'profiles', 'colours', 'tags', 'tagedit', 'install'] as const;
export type Form = (typeof FORMS)[number];

function form(id: Form): string {
  switch (id) {
    case 'pattern': return picture(BOX, part('left', 1, kit('sheet', 28, 54, 36)) + part('middle', 2, kit('sheet', 60, 50, 36)) + part('right', 3, kit('sheet', 92, 54, 36))
      + part('marks', 4, pop(badge(74, 30, 11, 'tick', 'ok') + badge(106, 34, 11, 'tick', 'ok'), 'idle')));
    case 'props': return picture(BOX, part('sheet', 1, kit('sheet', 50, 48, 54)) + part('padlock', 2, pop(kit('padlock', 86, 64, 36), 'idle')));
    case 'columns': return picture(BOX, part('table', 1, table(56, 50, 92)) + part('plus', 2, pop(badge(100, 22, 13, 'plus', 'stone'), 'idle')));
    case 'arrowloop': return picture(BOX, part('from', 1, kit('folder', 26, 58, 44)) + part('to', 2, kit('folder', 94, 58, 44)) + part('loop', 3, turn(60, 38, 16)));
    case 'sharemany': return picture(BOX, sheets(3) + part('chain', 4, pop(chain(84, 74, 26), 'idle')));
    case 'user': return picture(BOX, part('person', 1, person(54, 50, 72)) + part('key', 2, pop(`<g class="dg-key">${kit('key', 92, 70, 40)}</g>`, 'idle')));
    case 'group': return picture(BOX, part('back-left', 1, person(32, 56, 52)) + part('back-right', 2, person(88, 56, 52)) + part('front', 3, person(60, 52, 68, 'accent')));
    case 'rule': return picture(BOX, part('folder', 1, kit('folder', 50, 54, 88)) + part('shield', 2, pop(shield(92, 64, 36), 'idle')));
    case 'shareadmin': return picture(BOX, part('page', 1, kit('sheet', 48, 48, 52)) + part('link', 2, pop(chain(82, 62, 30), 'idle')));
    case 'source': return picture(BOX, part('disk', 1, kit('cylinder', 38, 58, 48)) + part('folder', 2, kit('folder', 80, 50, 70)) + part('plus', 3, pop(badge(102, 74, 13, 'plus', 'stone'), 'idle')));
    case 'export': return picture(BOX, part('app', 1, appWindow(30, 48, 44)) + part('out', 2, pop(arrow(62, 48, 22), 'idle')) + part('file', 3, kit('sheet', 94, 48, 34)));
    case 'import': return picture(BOX, part('file', 1, kit('sheet', 26, 48, 34)) + part('in', 2, pop(arrow(58, 48, 22), 'idle')) + part('app', 3, appWindow(90, 48, 44)));
    case 'profiles': return picture(BOX, part('saved', 1, appWindow(46, 40, 56)) + part('open', 2, appWindow(74, 58, 56)));
    case 'colours': return picture(BOX, part('stone', 1, disc(60, 34, 22)) + part('ok', 2, disc(42, 62, 22, 'ok')) + part('accent', 3, disc(78, 62, 22, 'accent')));
    case 'tags': return picture(BOX, part('tag', 1, tag(58, 50, 84)) + part('sparks', 2, pop(glint(100, 20, 7) + glint(18, 78, 6), 'twinkle')));
    case 'tagedit': return picture(BOX, part('sheet', 1, kit('sheet', 44, 48, 52)) + part('tag', 2, pop(tag(84, 68, 46), 'idle')));
    case 'install': return picture(BOX, part('computer', 1, kit('computer', 56, 50, 84)) + part('plus', 2, pop(badge(98, 24, 14, 'plus', 'stone'), 'idle')));
  }
}

/** The single picture of a window that asks without moving anything. */
export function scene(id: Scene | Form | string): string {
  if ((FORMS as readonly string[]).includes(id)) return form(id as Form);
  switch (id) {
    case 'nobin': return picture(BOX, part('server', 1, kit('server', 40, 50, 46)) + part('bin', 2, kit('bin', 84, 54, 40)) + part('no', 3, pop(badge(98, 70, 15, 'cross', 'stone'), 'idle')));
    case 'purge': return picture(BOX, part('bin-body', 1, kit('bin', 60, 52, 62, ['bin-body'])) + part('bin-lid', 2, `<g class="dg-lid dg-lid--up">${kit('bin', 60, 52, 62, ['bin-lid'])}</g>`)
      + part('sparks', 3, pop(glint(34, 20, 7) + glint(86, 14, 8) + glint(96, 40, 5), 'twinkle')));
    case 'parity': return picture(BOX, part('disk-a', 1, kit('cylinder', 38, 56, 52)) + part('disk-b', 2, kit('cylinder', 78, 56, 52)) + part('shield', 3, pop(shield(96, 28, 34), 'idle')));
    case 'elevate': return picture(BOX, part('padlock', 1, kit('padlock', 84, 50, 50)) + part('key', 2, pop(`<g class="dg-key">${kit('key', 30, 62, 52)}</g>`, 'idle')));
    case 'unsaved': return picture(BOX, part('sheet', 1, kit('sheet', 52, 48, 54)) + part('pencil', 2, pop(pencil(58, 72, 52, -42), 'idle')) + part('dot', 3, pop(badge(86, 24, 11, 'bang'), 'idle')));
    case 'runprogram': return picture(BOX, part('sheet', 1, kit('sheet', 56, 48, 56)) + part('play', 2, pop(kit('play', 78, 64, 40), 'idle')));
    case 'removeremote': return picture(BOX, part('cloud', 1, kit('cloud', 56, 46, 92)) + part('minus', 2, pop(badge(92, 70, 16, 'minus', 'stone'), 'idle')));
    case 'restart': return picture(BOX, part('app', 1, appWindow(60, 48, 52)) + part('turn', 2, turn(60, 48, 42)));
    case 'links': return picture(BOX, part('sheet-b', 1, kit('sheet', 70, 44, 46)) + part('sheet-a', 2, kit('sheet', 46, 54, 46)) + part('chain', 3, pop(chain(64, 78, 26), 'idle')));
    case 'samefile': return picture(BOX, part('disk', 1, kit('cylinder', 30, 60, 36)) + part('folder', 2, kit('folder', 92, 62, 46)) + part('sheet', 3, kit('sheet', 60, 40, 40)) + part('same', 4, pop(badge(78, 22, 13, 'equal'), 'idle')));
    case 'connect': return picture(BOX, shareMark(60, 48, 92));
    case 'sharedone': return picture(BOX, part('sheet', 1, kit('sheet', 50, 48, 52)) + part('chain', 2, pop(chain(82, 60, 30), 'idle')) + part('seal', 3, pop(badge(90, 24, 13, 'tick', 'ok'))));
    case 'conflicts': return picture(BOX, part('there', 1, kit('sheet', 44, 50, 52)) + part('new', 2, kit('sheet', 76, 50, 52)) + part('ask', 3, pop(badge(60, 80, 13, 'bang'), 'idle')));
    case 'purgerow': return picture(BOX, part('sheet', 1, kit('sheet', 54, 48, 54)) + part('gone', 2, pop(badge(86, 70, 16, 'cross'), 'idle'))
      + part('sparks', 3, pop(glint(28, 22, 6) + glint(90, 18, 7) + glint(100, 42, 5), 'twinkle')));
    case 'storeaway': return picture(BOX, part('box', 1, kit('box', 60, 64, 72)) + part('folder', 2, pop(kit('folder', 60, 26, 42), 'idle')));
    case 'fetchback': return picture(BOX, part('box', 1, kit('box', 46, 60, 66)) + part('folder', 2, pop(kit('folder', 88, 34, 42), 'idle')));
    case 'discard': return picture(BOX, part('box', 1, kit('box', 56, 52, 76)) + part('gone', 2, pop(badge(94, 72, 16, 'cross'), 'idle')));
    case 'removesource': return picture(BOX, part('folder', 1, kit('folder', 56, 48, 92)) + part('minus', 2, pop(badge(92, 70, 16, 'minus', 'stone'), 'idle')));
    case 'removeuser': return picture(BOX, part('person', 1, bust(56, 20, 24, 'stone')) + part('minus', 2, pop(badge(92, 70, 16, 'minus', 'stone'), 'idle')));
    case 'removegroup': return picture(BOX, part('back', 1, bust(42, 22, 19, 'stone')) + part('front', 2, bust(70, 30, 21, 'accent'))
      + part('minus', 3, pop(badge(98, 72, 15, 'minus', 'stone'), 'idle')));
    case 'revoke': return picture(BOX, part('key', 1, key(56, 50, 80)) + part('void', 2, pop(badge(92, 72, 16, 'cross'), 'idle')));
    case 'purgekey': return picture(BOX, part('log', 1, kit('sheet', 44, 44, 46)) + part('key', 2, key(70, 62, 60)) + part('minus', 3, pop(badge(96, 24, 14, 'minus', 'stone'), 'idle')));
    case 'signout': return picture(BOX, part('computer', 1, kit('computer', 52, 50, 66)) + part('padlock', 2, pop(kit('padlock', 92, 66, 30), 'idle')));
    case 'removepasskey': return picture(BOX, part('person', 1, bust(44, 20, 21, 'stone')) + part('key', 2, key(78, 64, 50))
      + part('minus', 3, pop(badge(98, 26, 14, 'minus', 'stone'), 'idle')));
    case 'endall': return picture(BOX, part('computer', 1, kit('computer', 40, 46, 54)) + part('key', 2, key(80, 64, 50)) + part('end', 3, pop(badge(96, 24, 15, 'cross'), 'idle')));
    case 'mcpwrite': return picture(BOX, part('key', 1, key(50, 44, 70)) + part('pencil', 2, pop(pencil(60, 82, 48, -40), 'idle')));
    case 'mcpreplace': return picture(BOX, part('key', 1, key(60, 48, 58)) + part('turn', 2, turn(60, 48, 40)));
    case 'gather': return picture(BOX, part('disk-left', 1, kit('cylinder', 28, 64, 36)) + part('disk-right', 2, kit('cylinder', 92, 64, 36)) + part('disk', 3, kit('cylinder', 60, 60, 54))
      + part('folder', 4, pop(kit('folder', 60, 24, 42), 'idle')));
    case 'perms': return picture(BOX, part('folder', 1, kit('folder', 52, 52, 88)) + part('padlock', 2, pop(kit('padlock', 90, 66, 36), 'idle')) + part('warn', 3, pop(badge(98, 22, 13, 'bang'), 'idle')));
    default: return picture(BOX, part('sheet', 1, kit('sheet', 60, 48, 56)));
  }
}

export const NAMED = ['newfolder', 'newfile', 'withsel', 'rename', 'shortcut', 'symlink', 'bookmark', 'preset', 'search', 'key'] as const;
export type Named = (typeof NAMED)[number];

const SHEETS: string[] = ['newfile', 'rename', 'shortcut', 'preset'];

/** The picture of a name dialog: the thing that comes into being, with a plus. */
export function made(id: Named, taken: boolean, folder = !SHEETS.includes(id)) {
  const key = id === 'key';
  const behind = taken && !key ? part('there', 1, `<g class="dg-there">${folder ? kit('folder', 44, 46, 84) : kit('sheet', 44, 46, 44)}</g>`) : '';
  const x = taken && !key ? 70 : 60;
  const thing = key ? part('key', 2, kit('key', 58, 46, 92)) : folder ? part('folder', 2, kit('folder', x, 52, 100)) : part('sheet', 2, kit('sheet', x, 50, 52));
  const pen = (at: number) => part('pencil', 3, pop(pencil(at, 74, 46, -40), 'idle'));
  const extras: Partial<Record<Named, string>> = {
    rename: pen(x + 2),
    withsel: part('papers', 3, pop(kit('sheet', x - 22, 18, 26) + kit('sheet', x + 22, 14, 26), 'idle')),
    shortcut: part('arrow', 3, pop(badge(x - 20, 72, 13, 'out', 'stone'), 'idle')),
    symlink: part('chain', 3, pop(chain(x + 24, 78, 24), 'idle')),
    bookmark: part('ribbon', 3, pop(ribbon(x + 22, 4, 14, 30), 'idle')),
    preset: pen(x + 2) + part('plus', 4, pop(badge(x + 38, 24, 15, 'plus', 'stone'), 'idle')),
    search: part('lens', 3, pop(lens(x + 26, 62, 13), 'idle')),
    key: pen(64),
  };
  const extra = extras[id] ?? part('plus', 3, pop(badge(x + 38, 24, 17, 'plus', 'stone'), 'idle'));
  return picture(BOX, behind + thing + (taken ? part('taken', 4, pop(badge(x + 34, 74, 15, 'bang'), 'idle')) : extra));
}

/** The picture of a window that asks for a value to check rather than a name, with a warning once it will not do. */
export function checked(id: 'gotoline' | 'reauth', bad: boolean) {
  const what = id === 'gotoline'
    ? page(64, 48) + part('arrow', 3, pop(badge(24, 54, 13, 'arrow', 'stone'), 'idle'))
    : part('padlock', 1, kit('padlock', 82, 50, 50)) + part('key', 2, pop(`<g class="dg-key">${kit('key', 32, 62, 52)}</g>`, 'idle'));
  return picture(BOX, what + (bad ? part('taken', 4, pop(badge(94, 74, 15, 'bang'), 'idle')) : ''));
}
