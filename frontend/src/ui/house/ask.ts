// A house window that asks one question before it does one thing: the picture of what happens, the question, and
// the verb beside the way out.
import { cancelBtn, win } from '@/core/windows';
import HouseBody from './HouseBody.vue';

export interface Ask {
  art: string;
  head: string;
  sub?: string;
  verb: string;
  g: string;
  // A question the verb asks first, for anything that cannot be taken back.
  sure?: string;
  layout?: 'scene' | 'warn';
  run: () => unknown;
  onClose?: () => void;
}

export function houseAsk({ art, head, sub, verb, g, sure, layout = 'scene', run, onClose }: Ask) {
  return win({
    title: head, house: layout, body: HouseBody, props: { head, sub, art, layout },
    foot: [cancelBtn(), { label: verb, g, primary: true, sure, run: () => { run(); } }],
    onClose,
  });
}
