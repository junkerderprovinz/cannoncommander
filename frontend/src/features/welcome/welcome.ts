// The welcome window: the logo, a greeting and the ways to lay out the app, each one taking effect the moment it is
// picked, so the panels behind the window already show it.
import raw from '@/assets/brand/cannoncommander.svg?raw';
import { host } from '@/core/host';
import { firstVisit, prefs, setPref } from '@/core/prefs';
import { useStyle } from '@/features/desktop/style';
import { t } from '@/i18n';

export type Way = 'single' | 'dual';
export interface Choice { id: Way; name: string; how: string }

export const choices = (): Choice[] => [
  { id: 'single', name: t('actions.single'), how: t('welcome.singleHow') },
  { id: 'dual', name: t('actions.dual'), how: t('welcome.dualHow') },
];

// In the desktop app a way also brings the keys and the clicks that go with it. In the browser those keys belong to
// the browser, so only the panels change.
export function chosen(): Way {
  if (host.desktop) return prefs.desktopStyle === 'explorer' ? 'single' : 'dual';
  return prefs.dual ? 'dual' : 'single';
}

export function choose(way: Way) {
  if (host.desktop) useStyle(way === 'single' ? 'explorer' : 'commander');
  else setPref('dual', way === 'dual');
}

export const welcomeDue = () => firstVisit() && !prefs.welcomed;

// A preview build greets every load, since whoever checks it has been there before and cannot see a first visit again.
export const welcomeOnLoad = () => import.meta.env.VITE_WELCOME_EVERY_LOAD === '1' || welcomeDue();

const SVG = 'http://www.w3.org/2000/svg';

// The master logo inline, its own shapes regrouped into the layers of a GlimStone picture: the frame at the back, then
// the barrels, their bands and the balls nearest. Its stylesheet would reach the whole page once inline, so the colours
// move onto the shapes. Once it has landed a flash goes off at each muzzle and the two cannons kick back, the upper one
// firing to the right and the lower one to the left.
export function welcomeLogo(): string {
  const doc = new DOMParser().parseFromString(raw, 'image/svg+xml');
  const root = doc.documentElement;
  const fills = new Map([...(root.querySelector('style')?.textContent ?? '').matchAll(/\.([\w-]+)\s*\{\s*fill:\s*([^;}\s]+)/g)].map((m) => [m[1]!, m[2]!]));
  root.querySelector('defs')?.remove();
  for (const el of root.querySelectorAll('[class]')) {
    const fill = fills.get(el.getAttribute('class')!);
    if (fill) el.setAttribute('fill', fill);
    el.removeAttribute('class');
  }
  const make = (tag: string, attrs: Record<string, string | number>) => {
    const el = doc.createElementNS(SVG, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    return el;
  };
  const part = (el: Element, name: string, layer: number) => {
    el.setAttribute('data-part', name);
    el.setAttribute('class', `glim-art-l${layer}`);
  };
  const logo = root.querySelector('#logo_v3')!;
  part(logo.firstElementChild!, 'frame', 1);
  const [low, , high] = [...root.querySelector('#kannonen')!.children];
  for (const [cannon, side] of [[low!, 'low'], [high!, 'high']] as const) {
    cannon.setAttribute('class', `wl-cannon wl-cannon--${side}`);
    const [barrel, bands] = [...cannon.children];
    part(barrel!, 'barrel', 2);
    part(bands!, 'bands', 3);
    for (const band of bands!.querySelectorAll(':scope > g')) band.setAttribute('class', 'glim-art-pop');
  }
  for (const ball of root.querySelectorAll('#bombe, #bombe-2')) {
    part(ball, 'ball', 4);
    const pop = make('g', { class: 'glim-art-pop' });
    pop.append(...ball.childNodes);
    ball.append(pop);
  }
  const puff = (x: number, y: number, side: string) => make('circle', { cx: x, cy: y, r: 46, class: `wl-puff wl-puff--${side}` });
  // A four-pointed flash at each muzzle, thrown out from the middle as the shot goes off.
  const flash = (x: number, y: number) => {
    const el = make('g', {});
    part(el, 'flash', 5);
    const burst = make('g', { class: 'glim-art-burst' });
    burst.append(make('path', { d: `M${x} ${y - 64}Q${x} ${y} ${x + 64} ${y}Q${x} ${y} ${x} ${y + 64}Q${x} ${y} ${x - 64} ${y}Q${x} ${y} ${x} ${y - 64}Z`, class: 'glim-art-fill-accent' }));
    el.append(burst);
    return el;
  };
  logo.append(puff(800, 303, 'high'), puff(200, 697, 'low'), flash(800, 303), flash(200, 697));
  root.setAttribute('class', 'glim-art glim-art-scene');
  for (const named of [root, ...root.querySelectorAll('[id], [data-name]')]) {
    named.removeAttribute('id');
    named.removeAttribute('data-name');
  }
  root.setAttribute('aria-hidden', 'true');
  root.setAttribute('focusable', 'false');
  return new XMLSerializer().serializeToString(root).replace(/ xmlns="[^"]*"/g, '');
}
