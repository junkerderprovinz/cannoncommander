// The tile Kontextmenü, which picks when each row of the app's own menus shows and moves it, in both builds. The
// computer's own menu, its properties dialog, Als Administrator ausführen and its icons come with desktop.ts.
import './shellmenu.css';
import { settingsTab } from '@/core/views';
import { type MenuShaper, shapeMenus } from '@/files/menus';
import { tl } from '@/i18n';
import { shape } from './custom';
import MenuTab from './MenuTab.vue';

// The system's row joins a menu before the person's shape applies, so it hides and moves like the app's own rows.
let system: MenuShaper | undefined;
export const reachSystemMenu = (fn: MenuShaper) => { system = fn; };

export default function setup() {
  shapeMenus((kind, items, at) => shape(kind, system ? system(kind, items, at) : items, at.shift));
  settingsTab({ id: 'ctxmenu', label: tl('shellmenu.tile'), g: 'IconMenu', group: 'files', order: 45, component: MenuTab });
}
