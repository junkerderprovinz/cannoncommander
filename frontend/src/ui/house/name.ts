// A house window that asks for one name: the picture of what comes into being with the name on it, and the field
// below. A name that is taken shows at once, so the verb waits until the name is free.
import { type Component, markRaw, reactive, watchEffect } from 'vue';
import { cancelBtn, type FootButton, win } from '@/core/windows';
import NameBody from './NameBody.vue';

export interface NameAsk {
  head: string;
  sub?: string | (() => string);
  value: string;
  // The name the entry has now, which a rename may keep.
  old?: string;
  // Selects the part before the extension, for a file.
  stem?: boolean;
  field?: string;
  label?: string;
  kind?: 'name' | 'number' | 'password';
  art: (taken: boolean) => string;
  // What the tag under the picture says for the value, the value itself unless given.
  tag?: (value: string) => string;
  verb: string;
  g: string;
  // A string says why the value cannot stand, where `takenText` would not fit.
  taken: (name: string) => boolean | string;
  takenText?: string;
  // Returning false keeps the window open, for a run that closes it once an answer comes.
  run: (name: string) => unknown;
  closed?: () => void;
  // Fields under the name, a component that gets `extra` and the name as `value`, and whether they hold the verb back.
  below?: Component;
  extra?: Record<string, unknown>;
  held?: (name: string) => boolean;
  // A component at the start of the foot, which gets `extra` too.
  start?: Component;
}

export function houseName({ head, sub, value, old, stem, field, label, kind = 'name', art, tag, verb, g, taken, takenText = '', run, closed, below, extra, held, start }: NameAsk) {
  const st = reactive({ name: value, taken: false, why: '', held: false });
  const foot = (blocked: boolean): FootButton[] => [cancelBtn(), { label: verb, g, primary: true, disabled: blocked, run: () => (run(st.name.trim()) === false ? false : undefined) }];
  const w = win({
    title: head, house: 'name', body: NameBody, props: { st, head, sub, stem, field, label, kind, art, tag, below: below && markRaw(below), extra },
    startBody: start, foot: foot(false),
    onClose: () => { stop(); closed?.(); },
  });
  const stop = watchEffect(() => {
    const name = st.name.trim(), bad = !!name && name !== old && taken(name);
    st.taken = !!bad;
    st.why = typeof bad === 'string' ? bad : takenText;
    st.held = !!held?.(name);
    w.foot = foot(!name || !!bad || st.held);
  }, { flush: 'sync' });
  return w;
}
