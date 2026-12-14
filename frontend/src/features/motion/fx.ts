// Motion that plays over the page rather than inside one component: a layer of its own above the panels, with
// nothing in it that takes a click. Every piece reads its numbers from the level's dials in motion.css and takes
// itself away when its animation ends, so a quick level and a slow one leave the page the same.
import { glyphBoth } from '@/core/glyphs';
import { dial } from '@/core/motion';
import { arc, disc, dot, glint, kit, mark, uid } from '@/ui/art/art';
import { type Blast, type Burst, burst, type Picture, splinters } from './burst';

type Vars = Record<string, string | number>;
interface Point { x: number; y: number }

const centre = (el: Element): Point => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

let layer: HTMLElement | null = null;
function host() {
  if (!layer?.isConnected) {
    layer = document.createElement('div');
    layer.className = 'fx-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.body.append(layer);
  }
  return layer;
}

const svg = (name: string) => {
  const g = glyphBoth(name);
  return `<svg viewBox="${g.viewBox}" fill="currentColor">${g.svg}</svg>`;
};

// The pieces are drawn as GlimStone draws its pictures, flat from the front with a lit and a shaded half in the picture
// palette: a cannonball with its glint, a cloud of smoke, a four-pointed spark, and a tumbleweed, an open ball of
// crossing twig loops with a few forked twigs sticking out, so the ground shows through it as it rolls, and the puff of
// dust it kicks up where it lands.
const LOOPS: readonly (readonly number[])[] = [
  [14.5, 15.5, 10.6, 6.4, 18], [15.5, 14.5, 10.2, 5.8, 78], [15, 15.8, 10.4, 5.2, 138],
  [15.6, 14, 7.2, 4, 48], [14.4, 15.6, 6.2, 3.4, 118],
];
const EDGE: readonly (readonly number[])[] = [[-160, -95], [-70, 10], [35, 100], [125, 185]];
const FORKS = [-128, -18, 112];
const W = 1.7;
const ring = (rx: number, ry: number) => `M${-rx} 0a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
const twigs = (role: string) => {
  const loops = LOOPS.map(([x, y, rx, ry, a]) =>
    `<path d="${ring(rx + W / 2, ry + W / 2)}${ring(rx - W / 2, ry - W / 2)}" fill-rule="evenodd" transform="translate(${x} ${y}) rotate(${a})" class="glim-art-fill-${role}"/>`);
  const edge = EDGE.map(([from, to]) => arc(15, 15, 12, W, from, to, role));
  const forks = FORKS.map((a) =>
    `<g transform="rotate(${a} 15 15)"><rect x="23" y="${15 - W / 2}" width="8" height="${W}" rx="${W / 2}" class="glim-art-fill-${role}"/>`
    + `<rect x="25.5" y="${15 - W / 2}" width="4.6" height="${W}" rx="${W / 2}" transform="rotate(-38 26.3 15)" class="glim-art-fill-${role}"/></g>`);
  return [...loops, ...edge, ...forks].join('');
};
const WEED = () => {
  const id = uid('weed');
  return mark([-2, -2, 34, 34], `<clipPath id="${id}"><path d="M-2 -2H32L-2 32Z"/></clipPath>${twigs('accent-shade')}<g clip-path="url(#${id})">${twigs('accent')}</g>`);
};
const DUST = () => mark([0, 0, 24, 9], dot(5, 6, 3, 'stone') + dot(12, 4.6, 4, 'stone') + dot(19, 6, 3, 'stone'));
const BALL = () => mark([0, 0, 14, 14], disc(7, 7, 6) + dot(4.9, 4.9, 1.4, 'cut'));
const CLOUD = () => mark([16, 14, 304, 200], kit('cloud', 168, 114, 304, ['cloud-body']));
const SPARK = () => mark([-10, -10, 20, 20], glint(0, 0, 9));

function piece(cls: string, vars: Vars, html: string | Node = '', into: Element = host()) {
  const el = document.createElement('div');
  el.className = cls;
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, typeof v === 'number' ? `${v}px` : v);
  if (typeof html === 'string') el.innerHTML = html;
  else el.append(html);
  const gone = (e: AnimationEvent) => { if (e.target === el) el.remove(); };
  el.addEventListener('animationend', gone);
  el.addEventListener('animationcancel', gone);
  into.append(el);
  return el;
}

// Plays a class on an element of the page once, again from the start when it is already playing.
export function replay(el: Element, cls: string) {
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
  const done = (e: Event) => {
    if (e.target !== el) return;
    el.classList.remove(cls);
    el.removeEventListener('animationend', done);
  };
  el.addEventListener('animationend', done);
}

// The lights of a copy run side by side across the way, a volley of them in the storm.
export function trace(from: Element, to: Element) {
  const a = centre(from), b = centre(to), dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy) || 1;
  const count = Math.max(1, Math.round(dial('--motion-trace-count'))), spread = dial('--motion-trace-spread');
  return Array.from({ length: count }, (_, i) => {
    const off = (i - (count - 1) / 2) * spread;
    return piece('fx-trace', { left: b.x - (dy / length) * off, top: b.y + (dx / length) * off, '--fx-dx': dx, '--fx-dy': dy, '--fx-angle': `${Math.atan2(dy, dx)}rad`, '--fx-i': String(i) });
  });
}

const puff = (at: Point, delay: string) =>
  [-1, 0, 1].map((side, i) => piece('fx-puff', { left: at.x, top: at.y, '--fx-side': String(side), '--fx-i': String(i), '--fx-delay': delay }, CLOUD()));

export function cannon(from: Element, to: Element) {
  const a = centre(from), b = centre(to);
  piece('fx-cannon', { left: b.x, top: b.y, '--fx-dx': b.x - a.x, '--fx-dy': b.y - a.y }, `<div class="fx-ball">${BALL()}</div>`);
  puff(b, 'var(--motion-cannon-dur)');
}

// Rows on their way to the trash, as many as the level allows: a hundred falling entries would only hide what is
// left. With no trash in sight they fall toward the bottom edge.
export function drop(rows: { el: Element; glyph: string; name: string }[], bin?: Element | null) {
  const target = bin && centre(bin);
  return rows.slice(0, Math.round(dial('--motion-drop-count'))).map(({ el, glyph: g, name }, i) => {
    const r = el.getBoundingClientRect();
    const label = document.createElement('span');
    label.textContent = name;
    return piece('fx-drop', { left: r.left, top: r.top, '--fx-dx': target ? target.x - r.left : 0, '--fx-dy': target ? target.y - r.top : 160, '--fx-i': String(i) }, svg(g) + label.outerHTML);
  });
}

export function smoke(from: Element) {
  const r = from.getBoundingClientRect();
  [0, 1, 2].forEach((i) => piece('fx-smoke', { left: r.left + r.width / 2, top: r.top, '--fx-i': String(i) }, CLOUD()));
}

export function salute(bar: Element) {
  const r = bar.getBoundingClientRect(), n = Math.round(dial('--motion-salute-count'));
  for (let i = 0; i < n; i++) piece('fx-salute', { left: r.left + (r.width * (i + 0.5)) / n, top: r.top + r.height / 2, '--fx-i': String(i) }, SPARK());
}

// Sparks thrown out from the middle of an element, evenly round with a little scatter, so no two fly the same way.
export function sparks(from: Element, rand = Math.random) {
  const at = centre(from), n = Math.round(dial('--motion-spark-count'));
  return Array.from({ length: n }, (_, i) => {
    const angle = ((i + rand() * 0.6) / n) * 2 * Math.PI, reach = 0.6 + rand() * 0.4;
    return piece('fx-spark', { left: at.x, top: at.y, '--fx-sx': (Math.cos(angle) * reach).toFixed(3), '--fx-sy': (Math.sin(angle) * reach).toFixed(3) }, SPARK());
  });
}

export function tumble(box: Element) {
  const r = box.getBoundingClientRect();
  return piece('fx-tumble', { left: r.left, top: r.top, width: r.width, height: r.height }, `<div class="fx-tumble-run"><div class="fx-weed-dust">${DUST()}</div><div class="fx-weed">${WEED()}</div></div>`);
}

// The burst in front of the muzzle as the header's cannon fires, pointing the way the ball goes.
export const muzzleFlash = (at: Point, size: number, dir: number) =>
  piece('fx-flash', { left: at.x, top: at.y, '--fx-size': size, '--fx-turn': dir > 0 ? '0deg' : '180deg' });

// The cloud the shot leaves: soft puffs that start at the muzzle, swell, drift on after the ball and rise.
export function gunSmoke(at: Point, size: number, dir: number, rand = Math.random) {
  return [0, 1, 2, 3, 4].map((i) => piece('fx-gunsmoke', {
    left: at.x + dir * size * (0.2 + i * 0.3), top: at.y + (rand() - 0.5) * size * 0.4, '--fx-size': size * (0.8 + rand() * 0.5),
    '--fx-gx': String(dir * (0.4 + i * 0.25 + rand() * 0.4)), '--fx-gy': String(0.3 + rand() * 0.7), '--fx-i': String(i),
  }));
}

// The logo's own ball, its shapes copied as they are and cut to their own box, flying from the screen position `from`
// to `to` with a trail of fire behind it. Flying left it is mirrored, so it rolls the other way.
export function flyBall(ball: SVGGraphicsElement, from: number, to: number) {
  const r = ball.getBoundingClientRect(), box = ball.getBBox(), dir = Math.sign(to - from) || 1;
  const drawing = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  drawing.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
  drawing.append(ball.cloneNode(true));
  const shot = piece('fx-shot', { left: from, top: r.top, width: r.width, height: r.height, '--fx-dx': to - from, '--fx-flip': String(dir) }, drawing);
  const trail = document.createElement('div');
  trail.className = 'fx-trail';
  shot.prepend(trail);
  return shot;
}

// The splinters fly over the whole page, above everything on it, on a canvas in a layer of their own.
export function shardLayer() {
  const layer = document.createElement('div');
  layer.className = 'fx-shards';
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  return { layer, flight: burst(layer) };
}

// Breaks an element of the head where the ball strikes it, at the height `y` on the side it comes from: a short flash
// and a puff of dust there, and the picture of the element bursts into splinters that the blast throws out and the
// ball carries on. The element itself stays where it is; the caller hides it while its splinters are about.
export function shatter(el: Element, pic: Picture | null, flight: Burst, dir: number, y: number, b: Blast, rand = Math.random) {
  const r = el.getBoundingClientRect(), into = flight.canvas.parentElement!;
  const strike = { x: dir > 0 ? r.left : r.right, y: Math.min(r.bottom, Math.max(r.top, y)) };
  const size = Math.max(14, Math.min(r.height, 40) * 0.7);
  if (pic) flight.hit(pic, r.left, r.top, strike, splinters(r.width, r.height, { x: strike.x - r.left, y: strike.y - r.top }, dir, b, rand), dir, b, rand);
  const flash = piece('fx-impact', { left: strike.x, top: strike.y, '--fx-size': size }, '', into);
  const dust = [0, 1, 2, 3].map((i) => piece('fx-dust', {
    left: strike.x, top: strike.y, '--fx-size': size * (0.6 + rand() * 0.4), '--fx-i': String(i),
    '--fx-gx': String(dir * (0.3 + rand() * 0.8)), '--fx-gy': String(rand() * 1.2 - 0.8),
  }, '', into));
  return [flash, ...dust];
}
