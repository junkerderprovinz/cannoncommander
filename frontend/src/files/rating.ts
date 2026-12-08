// Stars for songs and photos. The rating cell of the list and the row menu write them into the files, where Explorer
// and the music players read them.
import { api } from '@/api/client';
import type { FsRating } from '@/api/types';
import { ext } from '@/core/glyphs';
import type { MenuEntry, MenuItem } from '@/core/menu';
import { toast } from '@/core/toast';
import { plural, serverText, t } from '@/i18n';
import { useListing } from '@/stores/listing';
import type { Entry } from './entries';
import { inArchive, join, split } from './paths';

const RATEABLE = new Set(['mp3', 'flac', 'ogg', 'opus', 'jpg', 'jpeg']);
// Explorer and Lightroom show a photo's rating in whole stars, so the server takes no halves for one.
const WHOLE_STARS = new Set(['jpg', 'jpeg']);

// folder is where the file lies. Files inside an archive can not be written.
export const rateable = (k: { name: string; dir?: boolean }, folder: string) => !k.dir && !inArchive(folder) && RATEABLE.has(ext(k.name));

export const halves = (k: { name: string }) => !WHOLE_STARS.has(ext(k.name));

export const starsOf = (k: Entry) => (typeof k.meta?.rating === 'number' ? k.meta.rating : 0);

export async function rate(paths: string[], stars: number) {
  let got: FsRating;
  try {
    got = await api.fsRating(paths, stars);
  } catch (e) {
    toast((e as Error).message, 'warn');
    return;
  }
  if (got.rated.length) await useListing().remeta(got.rated, ['rating']).catch(() => {});
  // A copy over the file that broke off leaves the rated song beside it under a name of its own.
  for (const f of got.failed.filter((f) => f.code === 'mayBeDamaged')) {
    toast(t('rating.damaged', { name: split(f.path).pop()!, copy: String(f.params?.copy ?? '') }), 'fault');
  }
  const rest = got.failed.filter((f) => f.code !== 'mayBeDamaged');
  if (rest.length) toast(kept(rest), 'warn');
}

// kept names the first few files that kept their rating, and the reason where they all share one.
function kept(failed: FsRating['failed']) {
  const names = failed.slice(0, 3).map((f) => split(f.path).pop()!).join(', ') + (failed.length > 3 ? ', …' : '');
  const text = plural(failed.length, 'rating.kept', { names });
  const first = failed[0]!;
  const why = failed.every((f) => f.code === first.code) ? serverText(first.code) ?? first.detail : '';
  return why ? t('rating.keptWhy', { kept: text, why }) : text;
}

// The row menu's Bewertung for the songs and photos among the selection, in half stars unless a photo is among them.
export function ratingItems(sel: Entry[], folder: string): MenuItem[] {
  const files = sel.filter((k) => rateable(k, k.at || folder));
  if (!files.length) return [];
  const paths = files.map((k) => join(k.at || folder, k.name));
  const now = files.length === 1 ? starsOf(files[0]!) : -1;
  const step = files.every(halves) ? 0.5 : 1;
  const sub: MenuEntry[] = Array.from({ length: 5 / step }, (_, i) => (i + 1) * step)
    .map((n) => ({ label: plural(n, 'rating.stars'), radio: true, checked: () => now === n, run: () => rate(paths, n) }));
  return [{ id: 'rating', label: t('rating.menu'), g: 'IconStar', sub: [...sub, '-', { label: t('rating.remove'), g: 'IconClose', run: () => rate(paths, 0) }] }];
}
