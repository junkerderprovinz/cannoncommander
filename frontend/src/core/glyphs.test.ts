import coreGlyphs from '@glimstone/core/glyphs.json';
import { describe, expect, it } from 'vitest';
import { glyph, glyphBoth } from './glyphs';

const drawings = (name: string) => {
  const svg = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${glyphBoth(name).svg}</svg>`, 'image/svg+xml').documentElement;
  return [...svg.children].map((g) => g.getAttribute('class'));
};

describe('the glyphs', () => {
  it('carry a line drawing beside the filled one, also those drawn for CannonCommander', () => {
    for (const name of ['IconFolder', 'IconClock', 'IconHome', 'IconEject', 'IconColumns', 'IconPaneOne', 'IconPaneTwo', 'IconPaneLeft', 'IconPaneRight', 'IconPaneSend', 'IconPaneSame']) {
      expect(drawings(name), name).toEqual(['glim-glyph-filled', 'glim-glyph-line']);
      expect(glyphBoth(name).viewBox, name).toBe('0 0 24 24');
    }
  });

  it('keep a brand mark filled', () => {
    expect(glyphBoth('IconGithub')).toEqual(glyph('IconGithub'));
  });

  it('give every glyph of GlimStone a line drawing it has one for', () => {
    const bare = coreGlyphs.map((g) => g.name).filter((n) => drawings(n).length !== 2);
    expect(bare).toEqual(['IconGlyphsFilled', 'IconGithub', 'IconDiscord', 'IconPayPal', 'IconBitcoin']);
  });
});
