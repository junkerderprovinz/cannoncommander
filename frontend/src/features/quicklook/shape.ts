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

  // The height everything else needs: its content and the room the padding takes, rounded up to the whole pixels a
  // window has, since a player's height often ends in a fraction that would otherwise scroll. A song's cover fills
  // the width, so what it takes beside and below the cover stays the same at any size, and rounding the room beside it
  // down keeps the cover from coming out larger than the window has room for.
  const body = ref<HTMLElement | null>(null);
  const need = ref(0);
  const around = ref({ beside: 0, below: 0 });
  const sizer = new ResizeObserver(() => {
    const b = body.value, c = b?.querySelector<HTMLElement>(':scope > .cv-compact');
    if (!b || !c) return;
    const s = getComputedStyle(b);
    const padW = parseFloat(s.paddingLeft) + parseFloat(s.paddingRight), padH = parseFloat(s.paddingTop) + parseFloat(s.paddingBottom);
    need.value = Math.ceil(c.getBoundingClientRect().height + padH);
    const p = c.querySelector<HTMLElement>('.cv-paper, .cv-slide');
    page.value = p?.offsetHeight ? p.offsetWidth / p.offsetHeight : 0;
    const cover = c.querySelector<HTMLElement>('.cv-cover');
    if (cover) around.value = { beside: Math.floor(c.offsetWidth - cover.offsetWidth + padW), below: Math.ceil(c.offsetHeight - cover.offsetHeight + padH) };
  });
  watch([k, body], () => {
    sizer.disconnect();
    const c = body.value?.querySelector(':scope > .cv-compact');
    if (c) sizer.observe(c);
  }, { flush: 'post' });
  onBeforeUnmount(() => sizer.disconnect());

  // Text and the like take their content's height until someone pulls the window to another. A song shows its cover
  // as large as the window's height lets it, and the window takes only the width the cover needs.
  const sized = computed(() => !ratio.value && need.value > 0);
  const song = computed(() => sized.value && !!k.value && viewKind(k.value) === 'audio');

  return { ratio, paged, measure, body, need, around, sized, song };
}
