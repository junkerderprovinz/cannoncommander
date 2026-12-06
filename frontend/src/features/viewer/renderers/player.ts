// The play state of a video or audio element, as the prototype's player draws it: time, length, playing.
import { onBeforeUnmount, reactive, type Ref, watch } from 'vue';
import { toast } from '@/core/toast';
import { t } from '@/i18n';

// A stream the server makes from start on knows neither the time before start nor its own length, and moving in it
// means asking for a new one. length is 0 while the file plays as it is.
export interface Live {
  start: () => number;
  length: () => number;
  jump: (to: number, play: boolean) => void;
}

export interface PlayerOptions {
  live?: Live;
  // The renderer shows st.failed itself, so a failure needs no toast.
  quiet?: boolean;
}

export function usePlayer(media: Ref<HTMLMediaElement | null>, { live, quiet }: PlayerOptions = {}) {
  const st = reactive({ t: 0, dur: 0, playing: false, failed: false });
  let told = false;
  let dragging = false;
  const streaming = () => !!live?.length();

  const sync = () => {
    const m = media.value;
    if (!m) return;
    if (!dragging) st.t = (streaming() ? live!.start() : 0) + m.currentTime;
    if (streaming()) st.dur = live!.length();
    else if (Number.isFinite(m.duration)) st.dur = m.duration;
  };
  if (live) watch(live.length, (d) => { if (d) st.dur = d; }, { immediate: true });
  // timeupdate comes about four times a second, too seldom for a bar that should glide, so playing reads every frame.
  let frame = 0;
  const follow = () => { sync(); frame = requestAnimationFrame(follow); };
  const stop = () => { cancelAnimationFrame(frame); st.playing = false; };
  const on: Record<string, () => void> = {
    timeupdate: sync,
    loadedmetadata: sync,
    durationchange: sync,
    play: () => { st.playing = true; cancelAnimationFrame(frame); frame = requestAnimationFrame(follow); },
    pause: stop,
    ended: stop,
    error: () => { st.failed = true; stop(); },
  };
  watch(media, (m, old) => {
    for (const [ev, fn] of Object.entries(on)) {
      old?.removeEventListener(ev, fn);
      m?.addEventListener(ev, fn);
    }
  }, { immediate: true });

  // A format the browser cannot play says so once, when someone presses play, not while the poster shows.
  const cannot = () => {
    if (told || quiet) return;
    told = true;
    toast(t('viewer.media.cantPlay'), 'warn');
  };

  function toggle() {
    const m = media.value;
    if (!m) return;
    if (st.failed) return cannot();
    if (m.paused) {
      if (m.ended && streaming()) return live!.jump(0, true);
      if (m.ended) m.currentTime = 0;
      m.play().catch((e: DOMException) => { if (e.name !== 'AbortError') { st.failed = true; cannot(); } });
    } else m.pause();
  }
  function seek(to: number) {
    const m = media.value;
    if (!m || !st.dur) return;
    to = Math.max(0, Math.min(st.dur, to));
    if (streaming()) {
      st.t = to;
      live!.jump(to, !m.paused);
      return;
    }
    m.currentTime = to;
    sync();
  }
  // Pointer on the scrub bar: a press jumps there and dragging follows. Every jump in a stream starts ffmpeg anew, so
  // there dragging only moves the bar and the stream follows once it is let go.
  function scrub(e: PointerEvent) {
    const bar = e.currentTarget as HTMLElement;
    const at = (ev: PointerEvent) => {
      const r = bar.getBoundingClientRect();
      return ((ev.clientX - r.left) / r.width) * st.dur;
    };
    bar.setPointerCapture(e.pointerId);
    if (streaming()) {
      dragging = true;
      const show = (ev: PointerEvent) => { st.t = Math.max(0, Math.min(st.dur, at(ev))); };
      show(e);
      bar.onpointermove = show;
      bar.onpointerup = (ev) => { bar.onpointermove = null; dragging = false; seek(at(ev)); };
      return;
    }
    seek(at(e));
    bar.onpointermove = (ev) => seek(at(ev));
    bar.onpointerup = () => { bar.onpointermove = null; };
  }

  const keys = (e: KeyboardEvent, combo: string) => {
    if ((combo === ' ' && !(e.target as Element).closest?.('button, input, textarea')) || combo === 'k') return toggle(), true;
    if (combo === 'ArrowRight') return seek(st.t + 10), true;
    if (combo === 'ArrowLeft') return seek(st.t - 10), true;
    return undefined;
  };

  onBeforeUnmount(() => { cancelAnimationFrame(frame); media.value?.pause(); });
  return { st, toggle, seek, scrub, keys };
}
