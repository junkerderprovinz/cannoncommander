// The dot on What's new: the running release counts as seen once its notes were open.
import { prefs, setPref } from '@/core/prefs';

// A build between two releases belongs to the older one, and a build without a number to none.
const releaseOf = (version: string) => /\d+\.\d+\.\d+/.exec(version)?.[0] ?? '';

export const unseen = (version: string) => (releaseOf(version) && prefs.notesSeen !== releaseOf(version) ? 1 : 0);

export function markSeen(version: string) {
  if (releaseOf(version)) setPref('notesSeen', releaseOf(version));
}
