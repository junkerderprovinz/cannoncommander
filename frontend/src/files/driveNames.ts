// A drive can go by a name of its own. It lives in the person's settings under the drive's path, so the path itself,
// and with it every shortcut, tab and link, stays as it is.
import { reactive } from 'vue';
import { host, windowsPaths } from '@/core/host';
import { prefs, setPref } from '@/core/prefs';
import { places } from '@/features/places/store';
import { useListing } from '@/stores/listing';
import { driveName } from './drives';
import { typedPath } from './paths';

export function isDrive(path: string) {
  const L = useListing();
  return !!L.placeOf(path)?.kind || places.volumes.some((v) => v.path === path)
    || [...L.lists.values()].some((l) => l.volume?.path === path && !!l.volume.kind);
}

// The path of the drive a source of the settings covers as a whole, as D:\ does, or null.
export function sourceDrive(folder: string) {
  const path = typedPath(folder, { windows: windowsPaths(), home: '' });
  return host.desktop && isDrive(path) ? path : null;
}

export function nameDrive(path: string, name: string) {
  const { [path]: _, ...rest } = prefs.driveNames;
  setPref('driveNames', name ? { ...rest, [path]: name } : rest);
}

// The name the drive shows without its letter, which taken as it is changes nothing.
export function shownDriveName(path: string) {
  if (prefs.driveNames[path]) return prefs.driveNames[path];
  const v = places.volumes.find((x) => x.path === path);
  return (useListing().placeLabel(path) ?? (v ? driveName(v) : '')).replace(/ \([A-Z]:\)$/, '');
}

// A drive shows in several places at once (the tree, the drives card, a panel, the settings), and its name is typed
// only in the one the rename came from.
export const naming = reactive({ path: '', at: '' });
export const panelPlace = (panel: number) => `panel${panel}`;
export const namingDrive = (path: string, at: string) => naming.path === path && naming.at === at;

export function renameDrive(path: string, at: string) {
  Object.assign(naming, { path, at });
}

export function endDriveName() {
  Object.assign(naming, { path: '', at: '' });
}

// An empty name gives the drive back the one the system knows it by.
export function saveDriveName(typed: string) {
  const { path } = naming;
  const name = typed.trim();
  endDriveName();
  if (path && name !== shownDriveName(path)) nameDrive(path, name);
}
