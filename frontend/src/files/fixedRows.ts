// The rows of the shortcuts card every user has, such as Downloads and the trash, which wait under the plus button once
// someone takes them out of the sidebar. They are kept by what they are rather than by path, since Downloads sits
// somewhere else on every computer.
import { addTo, extend } from '@/core/extend';
import type { MenuItem } from '@/core/menu';
import { prefs, setPref } from '@/core/prefs';
import { toast } from '@/core/toast';
import { t } from '@/i18n';

export const isHidden = (id: string) => prefs.hiddenPlaces.includes(id);

export const showRow = (id: string) => setPref('hiddenPlaces', prefs.hiddenPlaces.filter((k) => k !== id));

export function hideRow(id: string, name: string) {
  setPref('hiddenPlaces', [...prefs.hiddenPlaces, id]);
  toast(t('side.hidden', { name }), 'ok', { label: t('core.undo'), run: () => showRow(id) });
}

export const hideItem = (id: string, name: string): MenuItem => ({ label: t('side.hide'), g: 'IconUnlink', run: () => hideRow(id, name) });

export const hiddenRows = () => extend.sideFixed.flatMap((rows) => rows()).filter((r) => isHidden(r.id));

addTo('sideFixed', () => [{ id: 'trash', name: t('side.trash'), g: 'IconTrash' }]);
