import { describe, expect, it } from 'vitest';
import { createApp, h, nextTick } from 'vue';
import { EmptyState } from '@glimstone/vue';
import { EMPTY_KINDS, emptyArt, emptySvg } from './empty';

const parse = (svg: string) => new DOMParser().parseFromString(svg, 'text/html').querySelector('svg')!;
const ADDING = ['key', 'people', 'cloud', 'shield'];

describe('the pictures of an empty state', () => {
  it.each(EMPTY_KINDS)('draws %s as a house picture that comes together from its depths', (kind) => {
    const svg = parse(emptySvg(kind));
    expect(svg.getAttribute('class')).toContain('glim-art glim-art-scene');
    const parts = [...svg.querySelectorAll('[data-part]')];
    expect(parts.length).toBeGreaterThanOrEqual(2);
    expect(svg.querySelectorAll('[data-part] [data-part]')).toHaveLength(0);
    for (const p of parts) expect(p.getAttribute('class') ?? '', p.getAttribute('data-part')!).toMatch(/^(glim-art-l[1-7])?$/);
    expect(svg.querySelectorAll('[fill^="#"], [stroke^="#"], text')).toHaveLength(0);
  });

  it.each(EMPTY_KINDS)('draws %s in flat fills, with no outline around a shape', (kind) => {
    const lines = [...parse(emptySvg(kind)).querySelectorAll('[stroke-width]')].filter((el) => !el.closest('.glim-art-draw'));
    expect(lines).toHaveLength(0);
  });

  it.each(EMPTY_KINDS)('ends %s on a payoff after the parts have landed', (kind) => {
    expect(parse(emptySvg(kind)).querySelectorAll('.glim-art-pop, .glim-art-draw').length).toBeGreaterThan(0);
  });

  it('keeps a lone spark out where a mark of the picture already moves', () => {
    for (const kind of EMPTY_KINDS) {
      const svg = parse(emptySvg(kind));
      if (svg.querySelector('.glim-art-pop.glim-art-idle, [data-part="seal"]')) expect(svg.querySelectorAll('[data-part^="mote"]'), kind).toHaveLength(0);
    }
  });

  it('circles its round sparks in place, each on one turning group', () => {
    for (const kind of EMPTY_KINDS) {
      for (const o of parse(emptySvg(kind)).querySelectorAll('.glim-art-orbit')) {
        expect(o.parentElement!.matches('.glim-art-pop:not(.glim-art-idle)')).toBe(true);
        expect(o.querySelector('.glim-art-orbit, [class*="glim-art-pop"]')).toBeNull();
      }
    }
  });

  it('puts a plus only where the way out is adding something', () => {
    const withPlus = EMPTY_KINDS.filter((k) => parse(emptySvg(k)).querySelector('[data-part="plus"]'));
    expect(withPlus.sort()).toEqual([...ADDING].sort());
  });

  it('keeps the clips of two copies apart', () => {
    const ids = [...parse(emptySvg('search')).querySelectorAll('[id]'), ...parse(emptySvg('search')).querySelectorAll('[id]')].map((el) => el.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('stands in GlimStone’s picture slot and stays when the page draws again', async () => {
    const root = document.body.appendChild(document.createElement('div'));
    const app = createApp({ data: () => ({ n: 0 }), render() { return h('div', { 'data-n': this.n }, [h(EmptyState, { nested: true, glyph: emptyArt('folder'), title: 'Leer' })]); } });
    const vm = app.mount(root) as unknown as { n: number };
    const before = root.querySelector('.glim-empty-art > svg');
    expect(before).not.toBeNull();
    vm.n++;
    await nextTick();
    expect(root.querySelector('.glim-empty-art > svg')).toBe(before);
    app.unmount();
  });
});

describe('the kit the pictures draw from', () => {
  const KIT = Object.entries(import.meta.glob<string>('./kit/*.svg', { query: '?raw', import: 'default', eager: true }));

  it.each(KIT)('draws %s in flat fills, with no line of its own', (_, svg) => {
    expect(parse(svg).querySelectorAll('[stroke-width], [class*="glim-art-stroke"]')).toHaveLength(0);
  });
});
