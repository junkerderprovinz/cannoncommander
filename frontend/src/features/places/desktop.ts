// The shortcuts in the desktop app: the computer's own folders above the pinned ones, the folders used last below
// them, and a card with the drives, which follows sticks and shares as they come and go.
import './places.css';
import { h, watch } from 'vue';
import { on } from '@/api/sse';
import { addTo, SIDE_ROWS } from '@/core/extend';
import { G } from '@/core/glyphs';
import { host } from '@/core/host';
import { addRowMenuItems } from '@/files/menus';
import { join } from '@/files/paths';
import { t } from '@/i18n';
import { eject, ejectableAt, volumesChanged } from './actions';
import DrivesCard from './DrivesCard.vue';
import KnownRows from './KnownRows.vue';
import RecentRows from './RecentRows.vue';
import { loadPlaces, PLACE_GLYPHS, placeName, places, visited, type VolumesEvent, within } from './store';

export default function setup() {
  addTo('sideTop', () => h(KnownRows));
  addTo('sideRows', () => h(RecentRows), SIDE_ROWS.recent);
  addTo('sideFixed', () => places.folders.map((p) => ({ id: p.kind, name: placeName(p), g: PLACE_GLYPHS[p.kind] })), -1);
  addTo('sideFixed', () => [{ id: 'recent', name: t('places.recent'), g: 'IconClock' }], SIDE_ROWS.recent);
  addTo('sideCards', () => h(DrivesCard));
  addTo('afterGo', (path) => {
    visited.value++;
    // A share opened by its path joins the drives the first time.
    if (path.startsWith('/net/') && path.split('/').length > 3 && !places.volumes.some((v) => within(path, v))) void loadPlaces().catch(() => {});
  });
  addTo('treeDecorators', (path) => {
    const v = ejectableAt(path);
    return v && h('button', {
      class: 'unpin', 'data-eject': v.id, 'data-tip': t('places.eject'), 'aria-label': t('places.eject'),
      onClick: (e: MouseEvent) => { e.stopPropagation(); void eject(v); },
    }, [h(G, { n: 'IconEject' })]);
  });
  addRowMenuItems((sel, path) => {
    const v = sel.length === 1 && sel[0]!.dir ? ejectableAt(join(path, sel[0]!.name)) : undefined;
    return v ? [{ id: 'eject', label: t('places.eject'), g: 'IconEject', run: () => eject(v) }] : [];
  });
  on('desktop.volumes', (e) => volumesChanged(e.data as VolumesEvent));
  on('resync', () => { if (host.desktop) void loadPlaces().catch(() => {}); });
  watch(() => host.desktop, (desktop) => { if (desktop) void loadPlaces().catch(() => {}); }, { immediate: true });
}
