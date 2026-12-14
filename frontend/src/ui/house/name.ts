// A house window that asks for one name: the picture of what comes into being with the name on it, and the field
// below. A name that is taken shows at once, so the verb waits until the name is free.
import { reactive, watchEffect } from 'vue';
import { cancelBtn, type FootButton, win } from '@/core/windows';
import NameBody from './NameBody.vue';

export interface NameAsk {
  head: string;
  sub?: string;
  value: string;
  // The name the entry has now, which a rename may keep.
  old?: string;
  // Selects the part before the extension, for a file.
  stem?: boolean;
  field?: string;
  art: (taken: boolean) => string;
  verb: string;
  g: string;
  taken: (name: string) => boolean;
  takenText: string;
  run: (name: string) => unknown;
}

export function houseName({ head, sub, value, old, stem, field, art, verb, g, taken, takenText, run }: NameAsk) {
  const st = reactive({ name: value, taken: false });
  const foot = (blocked: boolean): FootButton[] => [cancelBtn(), { label: verb, g, primary: true, disabled: blocked, run: () => { run(st.name.trim()); } }];
  const w = win({
    title: head, house: 'name', body: NameBody, props: { st, head, sub, stem, field, art, takenText }, foot: foot(false),
    onClose: () => stop(),
  });
  const stop = watchEffect(() => {
    const name = st.name.trim(), bad = name !== old && taken(name);
    st.taken = bad;
    w.foot = foot(!name || bad);
  }, { flush: 'sync' });
  return w;
}
