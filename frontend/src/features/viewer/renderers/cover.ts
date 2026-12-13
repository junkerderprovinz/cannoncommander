import { body, disc, dot, glint, part, picture, pop, shape, uid } from '@/ui/art/art';
import { rng } from '../kinds';

// A song without a cover of its own gets a record in its folder's colour: a sleeve with the record sliding out of it,
// a note that drifts on beside it and two glints that twinkle. While the song plays the disc turns with its shine.
export function standInCover(folder: string): string {
  const hue = Math.floor(rng(folder)() * 360);
  const grooves = [24, 33, 42, 50].map((r) => `<circle cx="140" cy="100" r="${r}" fill="none" stroke-width="2" class="glim-art-stroke-stone-shade"/>`).join('');
  const record = `<g class="cv-rec-slide"><g class="cv-rec-disc"><circle cx="140" cy="100" r="58" class="cv-rec-vinyl"/>${grooves}${disc(140, 100, 18, 'accent')}${dot(140, 100, 4, 'cut')}`
    + '<path d="M101 82A43 43 0 0 1 122 61" fill="none" stroke-width="5" stroke-linecap="round" class="glim-art-stroke-detail"/></g></g>';
  const sleeve = body(12, 42, 114, 116, 10, 'accent') + dot(69, 100, 24, 'deep') + dot(69, 100, 9, 'accent-shade');
  const head = `M150 52a10 7.5 -20 1 0 20 -7a10 7.5 -20 1 0 -20 7Z`;
  const note = shape(head, [149, 37, 22, 22], 'accent', uid('note'))
    + body(165, 14, 5, 34, 2.5, 'accent')
    + shape('M168 14Q186 20 190 34Q184 28 168 26Z', [168, 14, 22, 20], 'accent', uid('flag'));
  return picture([0, 0, 200, 200],
    part('record', 2, record) + part('sleeve', 1, sleeve) + part('note', 5, pop(note, 'idle'))
    + part('glint-1', 6, pop(glint(186, 72, 8), 'twinkle')) + part('glint-2', 7, pop(glint(30, 26, 6), 'twinkle')),
    'cv-rec-art').replace('class="', `style="--art-accent: oklch(80% .15 ${hue}); --art-accent-shade: oklch(62% .14 ${hue})" class="`);
}
