// The waveform of a song. The server reads the real loudness of any song with ffmpeg. Without it, songs small enough
// to decode in the browser get theirs there, and the rest keep a steady made-up shape from their name, so the wave
// still works for seeking.
import { rawUrl, songPeaks } from '../content';
import { rng } from '../kinds';

const MAX_BYTES = 40 * 1024 * 1024;
// Silence still shows as a thin line, so the wave reads as one from end to end.
const FLOOR = 0.02;
const cache = new Map<string, Promise<number[] | null>>();
const raised = (v: number) => FLOOR + v * (1 - FLOOR);

export function madeUpPeaks(name: string, count: number): number[] {
  const r = rng(name);
  return Array.from({ length: count }, (_, k) => 0.14 + Math.abs(Math.sin(k * 0.11 + r() * 0.6)) * 0.5 + Math.abs(Math.sin(k * 0.53)) * 0.16 + r() * 0.2);
}

export function peaksOf(values: Float32Array, count: number): number[] {
  const step = Math.max(1, Math.floor(values.length / count));
  const out: number[] = [];
  for (let k = 0; k < count; k++) {
    let peak = 0;
    for (let i = k * step, end = Math.min(values.length, i + step); i < end; i += 4) peak = Math.max(peak, Math.abs(values[i]!));
    out.push(peak);
  }
  const top = Math.max(...out, 1e-6);
  return out.map((v) => raised(v / top));
}

async function decodedPeaks(path: string, size: number, count: number): Promise<number[] | null> {
  if (size > MAX_BYTES || typeof AudioContext === 'undefined') return null;
  const res = await fetch(rawUrl(path));
  if (!res.ok) return null;
  const ctx = new AudioContext();
  try {
    const audio = await ctx.decodeAudioData(await res.arrayBuffer());
    return peaksOf(audio.getChannelData(0), count);
  } finally {
    ctx.close().catch(() => {});
  }
}

export function realPeaks(path: string, size: number, count: number): Promise<number[] | null> {
  const key = `${path}
${count}`;
  if (!cache.has(key)) {
    cache.set(key, songPeaks(path, count).then((p) => p.map(raised), () => decodedPeaks(path, size, count)).catch(() => null));
  }
  return cache.get(key)!;
}

// The wave as an SVG path, one unit wide per peak and two high around 0: a bar for each peak, as tall above the middle
// as below it, with a gap to the next.
export function bars(peaks: number[]): string {
  const r = (v: number) => +v.toFixed(3);
  return peaks.map((p, x) => `M${r(x + 0.15)} ${r(-p)}h0.7V${r(p)}h-0.7Z`).join('');
}
