// The question before unsaved text is lost: back to the text, discard it on a second click, or save it first.
import { win } from '@/core/windows';
import { plural, t } from '@/i18n';
import HouseBody from '@/ui/house/HouseBody.vue';
import { scene } from '@/ui/house/scenes';

export interface Answers { keep: () => void; discard: () => void; save: () => void }

export function askUnsaved(names: string[], { keep, discard, save }: Answers) {
  const head = names.length === 1 ? t('editor.unsavedOne', { name: names[0]! }) : plural(names.length, 'editor.unsavedMany');
  return win({
    title: head, house: 'scene', body: HouseBody, props: { head, sub: t('editor.unsavedLose'), art: scene('unsaved') },
    foot: [
      { label: t('editor.keepEditing'), g: 'IconPencil', wayOut: true, run: () => { keep(); } },
      { label: t('editor.discard'), g: 'IconUndo', sure: t('editor.sureDiscard'), run: () => { discard(); } },
      { label: t(names.length === 1 ? 'editor.save' : 'editor.saveAll'), g: 'IconSave', primary: true, run: () => { save(); } },
    ],
  });
}
