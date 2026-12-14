import { describe, expect, it } from 'vitest';
import { standInCover } from './cover';

const parse = (svg: string) => new DOMParser().parseFromString(svg, 'text/html').querySelector('svg')!;

describe('the record that stands in for a song without a cover', () => {
  it('comes together from its depths: the sleeve, then the record behind it, then the note and the glints', () => {
    const svg = parse(standInCover('/music/Calexico'));
    expect(svg.classList.contains('glim-art-scene')).toBe(true);
    expect([...svg.querySelectorAll('[data-part]')].map((p) => `${p.getAttribute('data-part')} ${p.getAttribute('class')}`)).toEqual([
      'record glim-art-l2', 'sleeve glim-art-l1', 'note glim-art-l5', 'glint-1 glim-art-l6', 'glint-2 glim-art-l7',
    ]);
  });

  it('slides the record out of its sleeve and turns the disc together with its shine', () => {
    const disc = parse(standInCover('/music/Calexico')).querySelector('[data-part="record"] > .cv-rec-slide > .cv-rec-disc')!;
    expect(disc.querySelector('.glim-art-fill-detail')).not.toBeNull();
  });

  it('lets the note drift on and the glints twinkle once they have landed', () => {
    const svg = parse(standInCover('/music/Calexico'));
    expect(svg.querySelectorAll('[data-part="note"] > .glim-art-pop.glim-art-idle')).toHaveLength(1);
    expect(svg.querySelectorAll('[data-part^="glint"] > .glim-art-pop.glim-art-twinkle')).toHaveLength(2);
  });

  it('takes its colour from the folder, the same for every song in it', () => {
    const style = (folder: string) => parse(standInCover(folder)).getAttribute('style');
    expect(style('/music/Calexico')).toMatch(/--art-accent: oklch\(80% \.15 \d+\)/);
    expect(style('/music/Calexico')).toBe(style('/music/Calexico'));
    expect(style('/music/Calexico')).not.toBe(style('/music/Low'));
  });

  it('carries no text, since the name stands beside it', () => {
    expect(parse(standInCover('/music/Calexico')).querySelector('text')).toBeNull();
  });

  it('draws its grooves and shine as flat fills, with no lines around them', () => {
    expect(parse(standInCover('/music/Calexico')).querySelectorAll('[stroke-width]')).toHaveLength(0);
  });

  it('paints in the colours of the theme and keeps its clips apart from a second copy', () => {
    const one = parse(standInCover('/music/Calexico')), two = parse(standInCover('/music/Calexico'));
    expect(one.querySelectorAll('[fill^="#"], [stroke^="#"]')).toHaveLength(0);
    const ids = [...one.querySelectorAll('[id]'), ...two.querySelectorAll('[id]')].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
