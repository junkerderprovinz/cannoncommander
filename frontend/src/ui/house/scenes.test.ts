import { describe, expect, it } from 'vitest';
import { type End, end, made, scene, SCENES } from './scenes';

const parse = (svg: string) => new DOMParser().parseFromString(svg, 'text/html').querySelector('svg')!;
const ENDS: End[] = ['sheets', 'sheet', 'folder', 'bin', 'void', 'zip', 'disk'];

describe('the pictures of the house windows', () => {
  it('draws every end of a route and every scene in the colours of the theme', () => {
    for (const svg of [...ENDS.map((e) => end(e)), ...SCENES.map(scene)]) {
      const pic = parse(svg);
      expect(pic.classList.contains('glim-art-scene')).toBe(true);
      expect(pic.querySelectorAll('[fill^="#"], [stroke^="#"]')).toHaveLength(0);
    }
  });

  it('stacks as many sheets as are moving, up to three', () => {
    expect(parse(end('sheets', 1)).querySelectorAll('[data-part^="sheet"]')).toHaveLength(1);
    expect(parse(end('sheets', 7)).querySelectorAll('[data-part^="sheet"]')).toHaveLength(3);
  });

  it('shows what a name would make, and a warning beside it once the name is taken', () => {
    expect(parse(made('newfolder', false)).querySelector('[data-part="taken"]')).toBeNull();
    const taken = parse(made('newfolder', true));
    expect(taken.querySelector('[data-part="taken"]')).not.toBeNull();
    expect(taken.querySelector('[data-part="there"]')).not.toBeNull();
  });

  it('keeps the ids of two copies of one picture apart', () => {
    const one = parse(scene('restart')), two = parse(scene('restart'));
    const ids = [...one.querySelectorAll('[id]'), ...two.querySelectorAll('[id]')].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
