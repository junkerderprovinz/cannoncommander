import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, prefs, setPref } from './prefs';

const root = document.documentElement;

afterEach(() => {
  for (const key of ['light', 'glyphs', 'layout', 'tone', 'toneStrength'] as const) setPref(key, DEFAULT_PREFS[key]);
});

describe('the look on the root', () => {
  it('starts with the edge light, filled glyphs and cards', () => {
    expect([prefs.light, prefs.glyphs, prefs.layout]).toEqual(['edge', 'filled', 'cards']);
  });

  it('carries the light, the glyph style and the layout as they are set', () => {
    setPref('light', 'glow');
    setPref('glyphs', 'line');
    setPref('layout', 'flat');
    expect([root.dataset.light, root.dataset.glyphs, root.dataset.layout]).toEqual(['glow', 'line', 'flat']);
  });

  it('leans the stone toward a tone of its own, as far as the strength says', () => {
    setPref('tone', '#be95ff');
    setPref('toneStrength', 'strong');
    expect([root.style.getPropertyValue('--tone').toLowerCase(), root.dataset.tone]).toEqual(['#be95ff', 'strong']);
  });

  it('lets the stone follow the accent again once the tone is cleared', () => {
    setPref('tone', '#be95ff');
    setPref('tone', '');
    expect(root.style.getPropertyValue('--tone')).toBe('');
  });

  it('keeps a found stone', () => {
    setPref('light', 'stone');
    expect(root.dataset.light).toBe('stone');
  });
});
