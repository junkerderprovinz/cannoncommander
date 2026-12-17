// The shape of what the quick look shows: a picture or a film has its own, from the first frame, a document the shape
// of its page, and everything else takes the height its content needs. A picture, a film or a page also has its own
// size, which the window may grow to.
import { computed, onBeforeUnmount, type Ref, ref, watch } from 'vue';
import { type FileNode, viewKind } from '@/features/viewer/kinds';

// A page's shape as its aspect-ratio declares it. Its box rounds to whole pixels and the page's width follows its
// shape, so a shape read off the box would change the width it is read from again and again.
function shapeOf(p: HTMLElement) {
  const m = /([\d.]+)(?:\s*\/\s*([\d.]+))?/.exec(getComputedStyle(p).aspectRatio);
  const r = m ? Number(m[1]) / Number(m[2] ?? 1) : 0;
  return r > 0 && Number.isFinite(r) ? r : p.offsetHeight ? p.offsetWidth / p.offsetHeight : 0;
}

export function useShape(k: Ref<FileNode | undefined>, media: Ref<boolean>) {
  // Width over height of a picture or a film, and of a document's page.
  const frame = ref(0);
  const page = ref(0);
  const size = ref({ w: 0, h: 0 });
  watch(media, (m) => {
    if (!m) frame.value = 0;
    size.value = { w: 0, h: 0 };
  });
  // Sizes in CSS pixels, so a picture shows one of its pixels on each of the screen's. A page says its own size
  // where it knows it, since it may have been drawn at any.
  function measure(e: Event) {
    const el = e.target;
    const [w, h] = el instanceof HTMLVideoElement ? [el.videoWidth, el.videoHeight] : el instanceof HTMLImageElement ? [el.naturalWidth, el.naturalHeight] : [0, 0];
    if (!w || !h) return;
    const own = { w: Math.round(w / devicePixelRatio), h: Math.round(h / devicePixelRatio) };
    if (media.value) {
      frame.value = w / h;
      size.value = own;
      return;
    }
    const paper = el instanceof Element ? el.closest<HTMLElement>('.cv-paper') : null;
    if (paper && paper === body.value?.querySelector('.cv-paper')) {
      const { w: pw, h: ph } = paper.dataset;
      size.value = pw && ph ? { w: Number(pw), h: Number(ph) } : own;
    }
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
    page.value = p ? shapeOf(p) : 0;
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

  return { ratio, paged, measure, size, body, need, around, sized, song };
}
