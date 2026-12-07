// The shape of what the quick look shows: a picture or a film has its own, from the first frame, a document the shape
// of its page, and everything else takes the height its content needs.
import { computed, onBeforeUnmount, type Ref, ref, watch } from 'vue';
import { type FileNode, viewKind } from '@/features/viewer/kinds';

export function useShape(k: Ref<FileNode | undefined>, media: Ref<boolean>) {
  // Width over height of a picture or a film, and of a document's page.
  const frame = ref(0);
  const page = ref(0);
  watch(media, (m) => { if (!m) frame.value = 0; });
  function measure(e: Event) {
    const el = e.target;
    if (!media.value) return;
    const [w, h] = el instanceof HTMLVideoElement ? [el.videoWidth, el.videoHeight] : el instanceof HTMLImageElement ? [el.naturalWidth, el.naturalHeight] : [0, 0];
    if (w && h) frame.value = w / h;
  }
  const ratio = computed(() => (media.value ? frame.value : page.value));
  const paged = computed(() => !media.value && page.value > 0);

  // The height everything else needs: its content and the room the padding takes, in whole pixels, as a window has
  // them.
  const body = ref<HTMLElement | null>(null);
  const need = ref(0);
  const sizer = new ResizeObserver(() => {
    const b = body.value, c = b?.querySelector<HTMLElement>(':scope > .cv-compact');
    if (!b || !c) return;
    const s = getComputedStyle(b);
    need.value = Math.ceil(c.offsetHeight + parseFloat(s.paddingTop) + parseFloat(s.paddingBottom));
    const p = c.querySelector<HTMLElement>('.cv-paper, .cv-slide');
    page.value = p?.offsetHeight ? p.offsetWidth / p.offsetHeight : 0;
  });
  watch([k, body], () => {
    sizer.disconnect();
    const c = body.value?.querySelector(':scope > .cv-compact');
    if (c) sizer.observe(c);
  }, { flush: 'post' });
  onBeforeUnmount(() => sizer.disconnect());

  // A song keeps the height of its content, since its cover and its waveform do not flow. Text and the like take
  // their content's height until someone pulls the window to another.
  const sized = computed(() => !ratio.value && need.value > 0);
  const song = computed(() => sized.value && !!k.value && viewKind(k.value) === 'audio');

  return { ratio, paged, measure, body, need, sized, song };
}
