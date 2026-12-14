import { describe, expect, it } from 'vitest';
import { standInCover } from './cover';

const parse = (svg: string) => new DOMParser().parseFromString(svg, 'text/html').querySelector('svg')!;

describe('the record that stands in for a song without a cover', () => {
  it('comes together from its depths: the sleeve, then the record behind it, then the note and the glints', () => {
    const svg = parse(standInCover());
    expect(svg.classList.contains('glim-art-scene')).toBe(true);
    expect([...svg.querySelectorAll('[data-part]')].map((p) => `${p.getAttribute('data-part')} ${p.getAttribute('class')}`)).toEqual([
      'record glim-art-l2', 'sleeve glim-art-l1', 'note glim-art-l5', 'glint-1 glim-art-l6', 'glint-2 glim-art-l7',
    ]);
  });

  it('slides the record out of its sleeve and turns the disc together with its shine', () => {
    const disc = parse(standInCover()).querySelector('[data-part="record"] > .cv-rec-slide > .cv-rec-disc')!;
    expect(disc.querySelector('.glim-art-fill-detail')).not.toBeNull();
  });

  it('lets the note drift on and the glints twinkle once they have landed', () => {
    const svg = parse(standInCover());
    expect(svg.querySelectorAll('[data-part="note"] > .glim-art-pop.glim-art-idle')).toHaveLength(1);
    expect(svg.querySelectorAll('[data-part^="glint"] > .glim-art-pop.glim-art-twinkle')).toHaveLength(2);
  });

  it('paints in the accent colour picked in the settings', () => {
    expect(parse(standInCover()).getAttribute('style')).toBeNull();
  });

  it('carries no text, since the name stands beside it', () => {
    expect(parse(standInCover()).querySelector('text')).toBeNull();
  });

  it('draws its grooves and shine as flat fills, with no lines around them', () => {
    expect(parse(standInCover()).querySelectorAll('[stroke-width]')).toHaveLength(0);
  });

  it('paints in the colours of the theme and keeps its clips apart from a second copy', () => {
    const one = parse(standInCover()), two = parse(standInCover());
    expect(one.querySelectorAll('[fill^="#"], [stroke^="#"]')).toHaveLength(0);
    const ids = [...one.querySelectorAll('[id]'), ...two.querySelectorAll('[id]')].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
