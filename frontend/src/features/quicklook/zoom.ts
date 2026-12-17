// Zooming into what the quick look shows, about the point under the pointer, so that point stays where it was.
import { nextTick, type Ref, ref, watch } from 'vue';

const STEP = 1.2, MOST = 8;

export function useZoom(body: Ref<HTMLElement | null>, file: Ref<unknown>) {
  const zoom = ref(1);
  watch(file, () => { zoom.value = 1; });

  function to(z: number, x?: number, y?: number) {
    const b = body.value, from = zoom.value;
    z = Math.min(MOST, Math.max(1, z));
    if (!b || z === from) return;
    const r = b.getBoundingClientRect();
    const px = (x ?? r.left + r.width / 2) - r.left, py = (y ?? r.top + r.height / 2) - r.top;
    const sx = b.scrollLeft + px, sy = b.scrollTop + py;
    zoom.value = z;
    void nextTick(() => {
      b.scrollLeft = (sx * z) / from - px;
      b.scrollTop = (sy * z) / from - py;
    });
  }

  const zoomBy = (e: WheelEvent) => to(zoom.value * STEP ** -Math.sign(e.deltaY), e.clientX, e.clientY);
  const unzoom = () => to(1);

  // A zoomed picture follows the pointer that holds it.
  function pan(e: PointerEvent) {
    const b = body.value;
    if (!b) return;
    let x = e.clientX, y = e.clientY;
    const move = (ev: PointerEvent) => {
      b.scrollLeft -= ev.clientX - x;
      b.scrollTop -= ev.clientY - y;
      x = ev.clientX;
      y = ev.clientY;
    };
    const done = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', done);
      removeEventListener('pointercancel', done);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', done);
    addEventListener('pointercancel', done);
  }

  return { zoom, zoomBy, unzoom, pan };
}
