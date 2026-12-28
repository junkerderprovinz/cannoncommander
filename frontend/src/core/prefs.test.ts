import { setSystemAccent, storageKey } from '@glimstone/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFS, PREFS_KEY, prefs, setPref } from './prefs';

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

describe('the system colour', () => {
  afterEach(() => {
    setSystemAccent(undefined);
    localStorage.clear();
    setPref('accent', DEFAULT_PREFS.accent);
  });

  it('paints a page set to it from the start, before the system answers again', async () => {
    localStorage.setItem(storageKey('system-accent'), '#0078D7');
    localStorage.setItem(PREFS_KEY, JSON.stringify({ accent: 'system' }));
    vi.resetModules();
    const fresh = await import('./prefs');
    fresh.applyPrefs();
    expect(fresh.prefs.accent).toBe('system');
    expect(root.style.getPropertyValue('--accent')).toBe('#0078D7');
  });
});
