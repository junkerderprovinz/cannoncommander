// The shape of what the quick look shows: a picture or a film has its own, from the first frame, and everything else
// takes the height its content needs.
import { onBeforeUnmount, type Ref, ref, watch } from 'vue';
import type { FileNode } from '@/features/viewer/kinds';

export function useShape(k: Ref<FileNode | undefined>, media: Ref<boolean>) {
  // Width over height, 0 for a file without a shape of its own.
  const ratio = ref(0);
  watch(media, (m) => { if (!m) ratio.value = 0; });
  function measure(e: Event) {
    const el = e.target;
    if (!media.value) return;
    const [w, h] = el instanceof HTMLVideoElement ? [el.videoWidth, el.videoHeight] : el instanceof HTMLImageElement ? [el.naturalWidth, el.naturalHeight] : [0, 0];
    if (w && h) ratio.value = w / h;
  }

  // The height everything else needs: its content and the room the head and the padding take.
  const body = ref<HTMLElement | null>(null);
  const need = ref(0);
  const sizer = new ResizeObserver(() => {
    const b = body.value, c = b?.querySelector<HTMLElement>(':scope > .cv-compact');
    if (!b || !c) return;
    const s = getComputedStyle(b);
    need.value = c.offsetHeight + parseFloat(s.paddingTop) + parseFloat(s.paddingBottom);
  });
  watch([k, body], () => {
    sizer.disconnect();
    const c = body.value?.querySelector(':scope > .cv-compact');
    if (c) sizer.observe(c);
  }, { flush: 'post' });
  onBeforeUnmount(() => sizer.disconnect());

  return { ratio, measure, body, need };
}
