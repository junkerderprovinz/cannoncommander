import { describe, expect, it } from 'vitest';
import { type End, end, FORMS, made, pile, scene, SCENES } from './scenes';

const parse = (svg: string) => new DOMParser().parseFromString(svg, 'text/html').querySelector('svg')!;
const ENDS: End[] = ['sheets', 'sheet', 'folder', 'bin', 'void', 'zip', 'disk'];

describe('the pictures of the house windows', () => {
  it('draws every end of a route and every scene in the colours of the theme', () => {
    for (const svg of [...ENDS.map((e) => end(e)), ...SCENES.map(scene), ...FORMS.map(scene)]) {
      const pic = parse(svg);
      expect(pic.classList.contains('glim-art-scene')).toBe(true);
      expect(pic.querySelectorAll('[fill^="#"], [stroke^="#"]')).toHaveLength(0);
    }
  });

  it('draws every scene as a picture of its own rather than the plain sheet', () => {
    const parts = (svg: string) => [...parse(svg).querySelectorAll<SVGElement>('[data-part]')].map((p) => p.dataset.part).join();
    const plain = parts(scene('unknown'));
    for (const id of SCENES) expect(parts(scene(id)), id).not.toBe(plain);
  });

  it('draws a picture of its own for every form window', () => {
    for (const id of FORMS) expect(parse(scene(id)).querySelectorAll('[data-part]').length, id).toBeGreaterThan(1);
    expect(new Set(FORMS.map((id) => [...parse(scene(id)).querySelectorAll('[data-part]')].map((p) => p.getAttribute('data-part')).join())).size).toBe(FORMS.length);
  });

  it('stacks as many sheets as are moving, up to three', () => {
    expect(parse(end('sheets', 1)).querySelectorAll('[data-part^="sheet"]')).toHaveLength(1);
    expect(parse(end('sheets', 7)).querySelectorAll('[data-part^="sheet"]')).toHaveLength(3);
  });

  it('starts a route at a folder, a sheet or a pile, after what is picked', () => {
    expect(parse(pile([{ dir: true }])).querySelector('[data-part="folder"]')).not.toBeNull();
    expect(parse(pile([{ dir: false }])).querySelector('[data-part="sheet"]')).not.toBeNull();
    expect(parse(pile([{}, {}, {}, {}])).querySelectorAll('[data-part^="sheet"]')).toHaveLength(3);
  });

  it('shows what a name would make, and a warning beside it once the name is taken', () => {
    expect(parse(made('newfolder', false)).querySelector('[data-part="taken"]')).toBeNull();
    const taken = parse(made('newfolder', true));
    expect(taken.querySelector('[data-part="taken"]')).not.toBeNull();
    expect(taken.querySelector('[data-part="there"]')).not.toBeNull();
  });

  it('draws a file or a folder for a rename, whichever is renamed, and the same kind behind it once the name is taken', () => {
    expect(parse(made('rename', false)).querySelector('[data-part="sheet"]')).not.toBeNull();
    const folder = parse(made('rename', true, true));
    expect(folder.querySelector('[data-part="folder"]')).not.toBeNull();
    expect(folder.querySelector('[data-part="sheet"]')).toBeNull();
    const behind = (svg: string) => parse(svg).querySelector('.dg-there > g')!.getAttribute('transform');
    expect(behind(made('rename', true))).toBe(behind(made('newfile', true)));
    expect(behind(made('rename', true, true))).toBe(behind(made('newfolder', true)));
  });

  it('keeps the ids of two copies of one picture apart', () => {
    const one = parse(scene('restart')), two = parse(scene('restart'));
    const ids = [...one.querySelectorAll('[id]'), ...two.querySelectorAll('[id]')].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
