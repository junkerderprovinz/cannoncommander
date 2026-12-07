// The waveform of a song. Songs small enough to decode in the browser get their real loudness; larger ones and
// those the browser cannot decode get a steady made-up shape from their name, so the wave still works for seeking.
import { rawUrl } from '../content';
import { rng } from '../kinds';

const MAX_BYTES = 40 * 1024 * 1024;
const cache = new Map<string, Promise<number[] | null>>();

export function madeUpPeaks(name: string, count: number): number[] {
  const r = rng(name);
  return Array.from({ length: count }, (_, k) => 0.14 + Math.abs(Math.sin(k * 0.11 + r() * 0.6)) * 0.5 + Math.abs(Math.sin(k * 0.53)) * 0.16 + r() * 0.2);
}

export function peaksOf(values: Float32Array, count: number): number[] {
  const step = Math.max(1, Math.floor(values.length / count));
  const out: number[] = [];
  for (let k = 0; k < count; k++) {
    let peak = 0;
    for (let i = k * step, end = Math.min(values.length, i + step); i < end; i += 16) peak = Math.max(peak, Math.abs(values[i]!));
    out.push(peak);
  }
  const top = Math.max(...out, 1e-6);
  return out.map((v) => 0.08 + (v / top) * 0.9);
}

export function realPeaks(path: string, size: number, count: number): Promise<number[] | null> {
  if (size > MAX_BYTES || typeof AudioContext === 'undefined') return Promise.resolve(null);
  const key = `${path}\n${count}`;
  if (!cache.has(key)) {
    cache.set(key, (async () => {
      const res = await fetch(rawUrl(path));
      if (!res.ok) return null;
      const ctx = new AudioContext();
      try {
        const audio = await ctx.decodeAudioData(await res.arrayBuffer());
        return peaksOf(audio.getChannelData(0), count);
      } finally {
        ctx.close().catch(() => {});
      }
    })().catch(() => null));
  }
  return cache.get(key)!;
}

// The wave's outline as an SVG path, one unit wide per peak and two high around 0: along the peaks above the middle
// and back mirrored below it. Each stretch bends through the midpoint to the next peak, so the edge has no corners.
export function outline(peaks: number[]): string {
  const r = (v: number) => +v.toFixed(3);
  const side = (xs: number[], sign: number) => {
    let d = '';
    for (let j = 1; j < xs.length - 1; j++) {
      const x = xs[j]!, y = sign * peaks[x]!, nx = xs[j + 1]!, ny = sign * peaks[nx]!;
      d += `Q${x} ${r(y)} ${r((x + nx) / 2)} ${r((y + ny) / 2)}`;
    }
    const last = xs.at(-1)!;
    return `${d}L${last} ${r(sign * peaks[last]!)}`;
  };
  const xs = peaks.map((_, x) => x);
  return `M0 ${r(-peaks[0]!)}${side(xs, -1)}L${xs.at(-1)} ${r(peaks.at(-1)!)}${side([...xs].reverse(), 1)}Z`;
}
