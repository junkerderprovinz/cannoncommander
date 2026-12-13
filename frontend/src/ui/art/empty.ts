// The pictures of an empty state, drawn as GlimStone draws its empty pictures: one thing from the front, standing free,
// and a yellow mark or two that drift on once they have landed, a round spark circling in place. A plus stands where the way out is adding something.
// They sit in the empty state's picture slot (.glim-empty-art) in place of the page glyph.
import { type Component, defineComponent, h } from 'vue';
import { body, disc, dot, kit, orbit, part, picture, plus, pop, rect, shape, uid } from './art';

export type EmptyKind =
  | 'apps' | 'box' | 'broken' | 'browser' | 'clean' | 'cloud' | 'database' | 'files' | 'filter' | 'folder' | 'jobs'
  | 'key' | 'link' | 'log' | 'pick' | 'people' | 'preview' | 'search' | 'shield' | 'synced' | 'trash' | 'unplayable'
  | 'unseen' | 'zip';

export const EMPTY_KINDS: EmptyKind[] = [
  'folder', 'files', 'pick', 'search', 'filter', 'clean', 'synced', 'broken', 'log', 'key', 'people', 'cloud', 'shield',
  'link', 'database', 'browser', 'preview', 'unseen', 'unplayable', 'trash', 'box', 'apps', 'jobs', 'zip',
];

// The middle of the drawing, so the thing fills most of the slot and the sparks round it may stray past its edge.
const BOX = [18, 8, 164, 123] as const;

const mote = (name: string, layer: number, x: number, y: number, r: number) => part(name, layer, orbit(disc(x, y, r, 'accent')));
const motes = (a: [number, number], b: [number, number]) => mote('mote-1', 5, a[0], a[1], 4.5) + mote('mote-2', 6, b[0], b[1], 5.5);
const adding = (x: number, y: number) => part('plus', 6, pop(plus(x, y), 'idle'));

// A sheet of paper by its middle, its lines left out or given as bars of the detail colour.
const sheet = (x: number, y: number, width: number) => kit('sheet', x, y, width, ['sheet-body']);
const lines = (x: number, y: number, widths: number[], gap = 12) =>
  widths.map((w, k) => rect(x, y + k * gap, w, 6, 3, 'detail')).join('');

// A green seal with its tick, which draws itself once the seal has popped.
const seal = (x: number, y: number, r: number) =>
  part('seal', 5, pop(disc(x, y, r, 'ok')))
  + part('tick', 6, `<g class="glim-art-draw"><path d="M${x - r * .42} ${y + r * .02}L${x - r * .1} ${y + r * .34}L${x + r * .46} ${y - r * .3}" pathLength="1" fill="none" stroke-width="${(r * .22).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" class="glim-art-stroke-cut"/></g>`);

// A magnifying glass by the middle of its lens, its handle down to the right.
const lens = (x: number, y: number, r: number) =>
  shape(`M${x + r * .62} ${y + r * .5}L${x + r * 1.7} ${y + r * 1.58}L${x + r * 1.5} ${y + r * 1.78}L${x + r * .42} ${y + r * .7}Z`, [x + r * .4, y + r * .5, r * 1.3, r * 1.3], 'accent')
  + `<circle cx="${x}" cy="${y}" r="${r}" stroke-width="${(r * .32).toFixed(1)}" class="glim-art-fill-deep glim-art-stroke-detail"/>`
  + `<path d="M${x - r * .5} ${y - r * .1}A${r * .55} ${r * .55} 0 0 1 ${x - r * .05} ${y - r * .52}" fill="none" stroke-width="${(r * .16).toFixed(1)}" stroke-linecap="round" class="glim-art-stroke-stone"/>`;

// A person from the front: a round head over rounded shoulders.
const person = (x: number, y: number, s: number, tone: 'stone' | 'accent') =>
  shape(`M${x - s} ${y + s * 2.1}V${y + s * 1.7}Q${x - s} ${y + s * .9} ${x} ${y + s * .9}Q${x + s} ${y + s * .9} ${x + s} ${y + s * 1.7}V${y + s * 2.1}Z`, [x - s, y + s * .9, s * 2, s * 1.2], tone)
  + disc(x, y + s * .25, s * .55, tone);

// A link of a chain, as a thick rounded ring tilted on its axis.
const ring = (x: number, y: number, tone: 'stone' | 'accent') => {
  const d = `M${x - 34} ${y - 16}A16 16 0 0 1 ${x - 18} ${y - 32}H${x + 18}A16 16 0 0 1 ${x + 34} ${y - 16}V${y + 16}A16 16 0 0 1 ${x + 18} ${y + 32}H${x - 18}A16 16 0 0 1 ${x - 34} ${y + 16}Z`
    + `M${x - 20} ${y - 6}A6 6 0 0 1 ${x - 14} ${y - 12}H${x + 14}A6 6 0 0 1 ${x + 20} ${y - 6}V${y + 6}A6 6 0 0 1 ${x + 14} ${y + 12}H${x - 14}A6 6 0 0 1 ${x - 20} ${y + 6}Z`;
  const id = uid('ring');
  return `<g transform="rotate(-30 ${x} ${y})"><clipPath id="${id}"><path d="${d}" clip-rule="evenodd"/></clipPath>`
    + `<path d="${d}" fill-rule="evenodd" class="glim-art-fill-${tone}-shade"/><path d="M${x - 34} ${y - 32}H${x + 34}L${x - 34} ${y + 32}Z" clip-path="url(#${id})" class="glim-art-fill-${tone}"/></g>`;
};

// The torn halves of a sheet, its tear running down the middle.
function torn() {
  const left = 'M50 26Q50 18 58 18H98L92 40L100 60L90 82L98 104L92 132H58Q50 132 50 124Z';
  const right = 'M104 18H126L150 42V124Q150 132 142 132H98L104 104L96 82L106 60L98 40Z';
  return part('left', 1, `<g transform="rotate(-6 74 75)">${shape(left, [50, 18, 50, 114])}${lines(60, 52, [26, 20, 28, 18])}</g>`)
    + part('right', 2, `<g transform="rotate(5 124 75)">${shape(right, [96, 18, 54, 114])}<path d="M126 18L150 42H132Q126 42 126 36Z" class="glim-art-fill-detail"/>${lines(112, 52, [24, 28, 20, 26])}</g>`);
}

const DRAW: Record<EmptyKind, () => string> = {
  folder: () => part('folder', 1, kit('folder', 100, 80, 124, ['folder-back', 'folder-front'])) + motes([150, 30], [168, 52]),
  files: () => part('back', 1, sheet(88, 72, 72)) + part('front', 2, sheet(110, 82, 72)) + motes([158, 26], [174, 48]),
  pick: () => part('folder', 1, kit('folder', 92, 78, 120, ['folder-back', 'folder-front']))
    + part('pointer', 5, pop(kit('pointer', 142, 112, 34), 'idle')),
  search: () => part('sheet', 1, sheet(84, 74, 78)) + part('lines', 2, lines(62, 44, [28, 40, 34]))
    + part('lens', 5, pop(lens(124, 92, 22), 'idle')),
  filter: () => part('sheet', 1, sheet(84, 74, 78)) + part('lines', 2, lines(62, 44, [28, 40, 34, 22]))
    + part('funnel', 5, pop(shape('M104 74H164Q170 74 166 80L144 104V128L126 136V104L102 80Q98 74 104 74Z', [98, 74, 72, 62], 'accent'), 'idle')),
  clean: () => part('sheet', 1, sheet(88, 74, 80)) + part('lines', 2, lines(64, 46, [30, 44, 38, 44])) + seal(132, 106, 24),
  synced: () => part('left', 1, sheet(72, 72, 68)) + part('right', 2, sheet(128, 72, 68))
    + part('lines', 3, lines(52, 44, [26, 36, 30]) + lines(108, 44, [26, 36, 30])) + seal(100, 112, 22),
  broken: () => torn() + motes([166, 30], [32, 40]),
  log: () => part('sheet', 1, kit('sheet', 96, 75, 92)) + motes([152, 28], [170, 50]),
  key: () => part('key', 1, `<g transform="rotate(-24 96 82)">${kit('key', 96, 82, 132)}</g>`) + adding(160, 30),
  people: () => part('back', 1, person(78, 38, 28, 'stone')) + part('front', 2, person(122, 50, 26, 'accent')) + adding(166, 28),
  cloud: () => part('cloud', 1, kit('cloud', 98, 80, 136, ['cloud-body']))
    + part('slot', 2, rect(56, 96, 88, 16, 8, 'deep') + rect(68, 101, 22, 6, 3, 'detail')) + adding(162, 30),
  shield: () => part('shield', 1, shape('M100 16L146 32V72Q146 114 100 136Q54 114 54 72V32Z', [54, 16, 92, 120]))
    + part('band', 2, pop(shape('M100 34L128 44V72Q128 98 100 114Z', [100, 34, 28, 80], 'accent'))) + adding(166, 30),
  link: () => part('back', 1, ring(80, 84, 'stone')) + part('front', 2, ring(122, 66, 'accent')) + motes([40, 34], [170, 116]),
  database: () => part('base', 1, kit('cylinder', 98, 78, 96)) + motes([156, 26], [172, 48]),
  browser: () => part('computer', 1, kit('computer', 96, 78, 128))
    + part('window', 2, body(64, 42, 64, 44, 6, 'accent') + rect(64, 42, 64, 10, 4, 'accent-shade')) + motes([166, 28], [178, 52]),
  preview: () => part('sheet', 1, sheet(82, 72, 78)) + part('lines', 2, lines(60, 42, [28, 40, 34]))
    + part('eye', 5, pop(kit('eye', 126, 106, 92), 'idle')),
  unseen: () => part('sheet', 1, sheet(82, 72, 78)) + part('lines', 2, lines(60, 42, [28, 40, 34]))
    + part('eye', 5, pop(kit('eyeoff', 126, 104, 92), 'idle')),
  unplayable: () => part('screen', 1, body(36, 24, 128, 92, 14) + rect(46, 34, 108, 72, 8, 'deep'))
    + part('stand', 2, body(84, 116, 32, 12, 0) + body(64, 126, 72, 12, 6))
    + part('play', 5, pop(disc(100, 70, 24, 'accent') + '<path d="M92 58L114 70L92 82Z" stroke-width="5" stroke-linejoin="round" class="glim-art-fill-cut glim-art-stroke-cut"/>'))
    + part('bar', 6, `<g transform="rotate(-38 100 70)">${rect(60, 64, 80, 12, 6, 'deep')}${body(63, 66, 74, 8, 4)}</g>`),
  trash: () => part('bin', 1, kit('bin', 100, 82, 86)) + motes([150, 26], [168, 48]),
  box: () => part('box', 1, kit('box', 100, 84, 124)) + motes([156, 24], [172, 46]),
  apps: () => part('tiles', 1, body(52, 22, 44, 44, 12) + body(104, 22, 44, 44, 12) + body(52, 74, 44, 44, 12))
    + part('tile', 5, pop(body(104, 74, 44, 44, 12, 'accent'), 'idle')),
  jobs: () => part('from', 1, kit('folder', 58, 82, 82, ['folder-back', 'folder-front']))
    + part('to', 2, kit('folder', 142, 82, 82, ['folder-back', 'folder-front']))
    + part('way', 3, [92, 100, 108].map((x) => dot(x, 86, 3.5, 'detail')).join(''))
    + part('sheet', 5, pop(kit('sheet', 100, 50, 30), 'idle')),
  zip: () => part('zip', 1, kit('zip', 98, 75, 88)) + motes([150, 26], [168, 50]),
};

/** The picture of an empty state, as markup. */
export const emptySvg = (kind: EmptyKind) => picture(BOX, DRAW[kind]());

const components = new Map<EmptyKind, Component>();

/** The picture as a component for EmptyState's glyph, in GlimStone's picture slot. One component per kind, so a
 *  redraw of the page keeps the picture rather than assembling it again, and each copy draws its own clips. */
export function emptyArt(kind: EmptyKind): Component {
  let made = components.get(kind);
  if (!made) {
    made = defineComponent({
      name: 'EmptyArt',
      setup() {
        const html = emptySvg(kind);
        return () => h('span', { class: 'glim-empty-art', innerHTML: html });
      },
    });
    components.set(kind, made);
  }
  return made;
}
