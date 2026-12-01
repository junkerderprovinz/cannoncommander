// The settings pages in their groups, as GlimStone's SettingsNav takes them.
import type { SettingsNavGroup } from '@glimstone/vue';
import { labelOf } from '@/core/actions';
import { glyphComponent } from '@/core/glyphs';
import { SETTINGS_GROUPS, settingsTabs } from '@/core/views';
import { t } from '@/i18n';

export function settingsGroups(): SettingsNavGroup[] {
  const shown = settingsTabs.filter((x) => !x.hidden?.());
  return SETTINGS_GROUPS.map((group) => ({
    title: t(`settings.groups.${group}`),
    items: shown.filter((x) => x.group === group).map((x) => ({ id: x.id, label: labelOf(x), glyph: glyphComponent(x.g) })),
  })).filter((g) => g.items.length);
}
