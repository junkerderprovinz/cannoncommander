// Neu, as Explorer and the Linux file managers have it: a folder, a shortcut, a text file and whatever the installed
// programs and the templates folder offer.
import { call, json } from '@/api/client';
import type { FsChanged } from '@/api/ops';
import { tools } from '@/api/tools';
import { action, actions } from '@/core/actions';
import { glyphOf } from '@/core/glyphs';
import { host, windowsPaths } from '@/core/host';
import { menu, type MenuEntry } from '@/core/menu';
import { toast } from '@/core/toast';
import { join, typedPath } from '@/files/paths';
import { t, tl } from '@/i18n';
import { usePanels } from '@/stores/panels';
import { useUser } from '@/stores/user';
import { houseName } from '@/ui/house/name';
import { made } from '@/ui/house/scenes';
import { freeName, namesIn, reveal } from '@/ui/tools';

export interface Template { id: string; name: string; ext: string; file: string }

export const listTemplates = async () => (await call<{ templates: Template[] }>('/fs/templates')).body?.templates ?? [];
const fromTemplate = (path: string, template: string) => call<FsChanged>('/fs/new', json('POST', { path, template }));

export function newFrom(tpl: Template) {
  const folder = usePanels().T().path;
  houseName({
    head: t('filesystem.templateHead'), sub: t('filesystem.templateSub', { name: tpl.name }), value: freeName(namesIn(folder), tpl.file + tpl.ext), stem: true,
    verb: t('names.create'), g: 'IconAdd', art: (taken) => made('newfile', taken), takenText: t('names.taken'),
    taken: (name) => namesIn(folder).has(name),
    run: (name) => fromTemplate(join(folder, name), tpl.id).then(() => reveal(join(folder, name)), (e) => toast((e as Error).message, 'warn')),
  });
}

// The target is typed the way Windows writes it, and the shortcut takes its name from it.
export function newShortcut() {
  const folder = usePanels().T().path;
  const target = (typed: string) => typedPath(typed, { windows: windowsPaths(), home: useUser().me.home || '/' });
  const whole = (path: string) => path.startsWith('/') && path !== '/';
  const nameOf = (typed: string) => {
    const path = target(typed);
    return whole(path) ? t('filesystem.shortcutName', { name: path.split('/').pop()! }) + '.lnk' : '';
  };
  houseName({
    head: t('filesystem.shortcutHead'), sub: t('filesystem.shortcutSub'), value: '', field: 'sc-target', label: t('filesystem.target'),
    verb: t('names.create'), g: 'IconLink', art: (taken) => made('shortcut', taken), tag: nameOf,
    taken: (typed) => (!whole(target(typed)) ? t('filesystem.wholePath') : namesIn(folder).has(nameOf(typed)) && t('filesystem.shortcutTaken')),
    run: (typed) => {
      const path = join(folder, nameOf(typed));
      tools.shortcut(target(typed), path).then(() => reveal(path), (e) => toast((e as Error).message, 'warn'));
    },
  });
}

function entries(list: Template[]): MenuEntry[] {
  return [
    'newFolder',
    ...(host.os === 'windows' ? [{ label: t('filesystem.shortcut'), g: 'IconLink', run: newShortcut }] : []),
    'newFile',
    ...(list.length ? ['-'] : []),
    ...list.map((tpl) => ({ label: tpl.name, g: glyphOf({ name: 'x' + tpl.ext }), run: () => newFrom(tpl) })),
  ];
}

// The desktop app has a submenu Neu in the menus of the list; a key or the palette opens it where the panel is.
export async function registerNewMenu() {
  const list = await listTemplates().catch(() => []);
  action('newMenu', {
    label: tl('filesystem.new'), g: 'IconAdd', needs: 'writable', run: () => {
      const r = document.querySelector('.panel.active .pathbar')?.getBoundingClientRect() || { left: 300, bottom: 120 };
      menu(r.left, r.bottom + 6, entries(list));
    },
  });
  Object.assign(actions.newMenu!, { sub: entries(list) });
}
