// Asks before the storeroom does anything, with one sentence for each step of the server's plan.
import type { StoreroomOp } from '@/api/storeroom';
import { ask } from '@/features/transfer/ask';
import { plural, t } from '@/i18n';
import { scene } from '@/ui/house/scenes';
import StepsBody from './StepsBody.vue';

const ART: Record<StoreroomOp, string> = { store: 'storeaway', restore: 'fetchback', discard: 'discard' };
const VERBS: Record<StoreroomOp, string> = { store: 'IconArchive', restore: 'IconRestore', discard: 'IconTrash' };

export async function askSteps(op: StoreroomOp, lines: string[]) {
  const head = plural(lines.length, `diskusage.storeroom.askHead.${op}`);
  const props = { head, sub: t(`diskusage.storeroom.askSub.${op}`), art: scene(ART[op]), lines };
  const go = { label: t(`diskusage.storeroom.${op}`), g: VERBS[op], primary: true, sure: op === 'discard' ? t('core.sureRemove') : undefined, answer: true };
  return (await ask<boolean>({ title: head, house: 'scene', body: StepsBody, props }, [go])) === true;
}
