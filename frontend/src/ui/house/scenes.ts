// The pictures of the house windows, drawn from the house kit: every symbol in the picture palette, lit on its upper
// left half, standing on nothing. A route window shows its two ends apart and the sheets travel between them in HTML,
// so the travel and the progress can be one thing.
import { body, disc, glint, kit, part, picture, pop, rect, shape, uid } from '@/ui/art/art';
import { person } from '@/ui/art/empty';

const BOX = [0, 0, 120, 96] as const;

// A mark on a small disc in the corner of a picture: the verdict a picture carries.
function badge(cx: number, cy: number, r: number, mark: 'tick' | 'cross' | 'bang' | 'minus' | 'equal' | 'plus', tone: 'ok' | 'accent' | 'stone' = 'accent') {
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

// A link: two rounded rings through each other.
function chain(cx: number, cy: number, s: number) {
  const ring = (x: number, a: number) => `<rect x="${x - s * 0.5}" y="${cy - s * 0.22}" width="${s}" height="${s * 0.44}" rx="${s * 0.22}" fill="none" stroke-width="${s * 0.14}" transform="rotate(${a} ${x} ${cy})" class="glim-art-stroke-accent"/>`;
  return ring(cx - s * 0.32, -28) + ring(cx + s * 0.32, -28);
}

export type End = 'sheets' | 'folder' | 'bin' | 'void' | 'zip' | 'disk' | 'sheet';

/** One end of a route, as a tile picture. */
export function end(kind: End, n = 3) {
  switch (kind) {
    case 'sheets': return picture(BOX, sheets(n));
    case 'sheet': return picture(BOX, part('sheet', 1, kit('sheet', 60, 48, 56)));
    case 'folder': return picture(BOX, part('folder', 1, kit('folder', 60, 50, 108)));
    case 'bin': return picture(BOX, part('bin-body', 1, kit('bin', 60, 50, 66, ['bin-body'])) + part('bin-lid', 2, `<g class="dg-lid">${kit('bin', 60, 50, 66, ['bin-lid'])}</g>`));
    case 'zip': return picture(BOX, part('zip', 1, kit('zip', 60, 48, 58)));
    case 'disk': return picture(BOX, part('disk', 1, kit('cylinder', 60, 48, 76)));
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
  'removepasskey', 'endall', 'mcpwrite', 'mcpreplace'] as const;
export type Scene = (typeof SCENES)[number];

/** The single picture of a window that asks without moving anything. */
export function scene(id: Scene | string): string {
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
    case 'removeuser': return picture(BOX, part('person', 1, person(56, 20, 24, 'stone')) + part('minus', 2, pop(badge(92, 70, 16, 'minus', 'stone'), 'idle')));
    case 'removegroup': return picture(BOX, part('back', 1, person(42, 22, 19, 'stone')) + part('front', 2, person(70, 30, 21, 'accent'))
      + part('minus', 3, pop(badge(98, 72, 15, 'minus', 'stone'), 'idle')));
    case 'revoke': return picture(BOX, part('key', 1, key(56, 50, 80)) + part('void', 2, pop(badge(92, 72, 16, 'cross'), 'idle')));
    case 'purgekey': return picture(BOX, part('log', 1, kit('sheet', 44, 44, 46)) + part('key', 2, key(70, 62, 60)) + part('minus', 3, pop(badge(96, 24, 14, 'minus', 'stone'), 'idle')));
    case 'signout': return picture(BOX, part('computer', 1, kit('computer', 52, 50, 66)) + part('padlock', 2, pop(kit('padlock', 92, 66, 30), 'idle')));
    case 'removepasskey': return picture(BOX, part('person', 1, person(44, 20, 21, 'stone')) + part('key', 2, key(78, 64, 50))
      + part('minus', 3, pop(badge(98, 26, 14, 'minus', 'stone'), 'idle')));
    case 'endall': return picture(BOX, part('computer', 1, kit('computer', 40, 46, 54)) + part('key', 2, key(80, 64, 50)) + part('end', 3, pop(badge(96, 24, 15, 'cross'), 'idle')));
    case 'mcpwrite': return picture(BOX, part('key', 1, key(50, 44, 70)) + part('pencil', 2, pop(pencil(60, 82, 48, -40), 'idle')));
    case 'mcpreplace': return picture(BOX, part('key', 1, key(60, 48, 58)) + part('turn', 2, turn(60, 48, 40)));
    default: return picture(BOX, part('sheet', 1, kit('sheet', 60, 48, 56)));
  }
}

/** The picture of a name dialog: the thing that comes into being, with a plus. */
export function made(id: string, taken: boolean, folder = id !== 'newfile' && id !== 'rename') {
  const behind = taken ? part('there', 1, `<g class="dg-there">${folder ? kit('folder', 44, 46, 84) : kit('sheet', 44, 46, 44)}</g>`) : '';
  const x = taken ? 70 : 60;
  const thing = folder ? part('folder', 2, kit('folder', x, 52, 100)) : part('sheet', 2, kit('sheet', x, 50, 52));
  const extra = id === 'rename'
    ? part('pencil', 3, pop(pencil(x + 2, 74, 46, -40), 'idle'))
    : id === 'withsel'
      ? part('papers', 3, pop(kit('sheet', x - 22, 18, 26) + kit('sheet', x + 22, 14, 26), 'idle'))
      : part('plus', 3, pop(badge(x + 38, 24, 17, 'plus', 'stone'), 'idle'));
  return picture(BOX, behind + thing + (taken ? part('taken', 4, pop(badge(x + 34, 74, 15, 'bang'), 'idle')) : extra));
}
