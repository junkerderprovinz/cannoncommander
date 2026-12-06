// A drive can go by a name of its own. It lives in the person's settings under the drive's path, so the path itself,
// and with it every shortcut, tab and link, stays as it is.
import { reactive } from 'vue';
import NameBody from '@/features/names/NameBody.vue';
import { host, windowsPaths } from '@/core/host';
import { prefs, setPref } from '@/core/prefs';
import { cancelBtn, win } from '@/core/windows';
import { places } from '@/features/places/store';
import { t } from '@/i18n';
import { useListing } from '@/stores/listing';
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

// The field starts from the name the drive shows without its letter, which taken as it is changes nothing.
export function renameDrive(path: string) {
  const shown = prefs.driveNames[path] ?? useListing().placeLabel(path)?.replace(/ \([A-Z]:\)$/, '') ?? '';
  const st = reactive({ name: shown });
  win({
    title: t('drives.rename'),
    body: NameBody,
    props: { st, field: 'drn', hint: t('drives.renameHint') },
    foot: [cancelBtn(), { label: t('side.rename'), g: 'IconPencil', primary: true, run: () => {
      const name = st.name.trim();
      if (name !== shown) nameDrive(path, name);
      return true;
    } }],
  });
}
