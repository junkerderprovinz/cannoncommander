import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, h, nextTick, ref } from 'vue';
import type { FileNode } from '../kinds';
import Audio from './Audio.vue';
import { outline } from './peaks';
import { usePlayer } from './player';

let frames: FrameRequestCallback[] = [];
const nextFrame = () => frames.splice(0).forEach((f) => f(0));
const apps: ReturnType<typeof createApp>[] = [];

function mount(render: () => ReturnType<typeof h>) {
  const app = createApp({ render });
  app.mount(document.body.appendChild(document.createElement('div')));
  apps.push(app);
}

beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => { frames = []; });
});
afterEach(() => {
  apps.splice(0).forEach((a) => a.unmount());
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('the player', () => {
  it('follows a playing track on every frame, between the browser\'s time updates', () => {
    const media = Object.assign(new EventTarget(), { currentTime: 0, duration: 120, paused: true, pause() {} });
    let st: ReturnType<typeof usePlayer>['st'] | undefined;
    const Probe = { setup() { st = usePlayer(ref(media as unknown as HTMLMediaElement)).st; return () => h('i'); } };
    mount(() => h(Probe));
    media.dispatchEvent(new Event('loadedmetadata'));
    media.dispatchEvent(new Event('play'));
    media.currentTime = 10.016;
    nextFrame();
    expect(st!.t).toBe(10.016);
    media.currentTime = 10.033;
    nextFrame();
    expect(st!.t).toBe(10.033);
    media.dispatchEvent(new Event('pause'));
    expect(frames).toEqual([]);
  });
});

describe('the song\'s wave', () => {
  it('fills up to the exact playing position, not bar by bar', async () => {
    const n: FileNode = { name: 'lied.mp3', size: 1000, time: 0 };
    mount(() => h(Audio, { n, folder: '/Musik', sibs: [n], compact: true }));
    await nextTick();
    const audio = document.querySelector('audio')!;
    Object.defineProperty(audio, 'duration', { value: 200, configurable: true });
    Object.defineProperty(audio, 'currentTime', { value: 50.5, configurable: true });
    audio.dispatchEvent(new Event('loadedmetadata'));
    await nextTick();
    expect(document.querySelector<HTMLElement>('.cv-wave')!.style.getPropertyValue('--p')).toBe('25.25%');
  });

  it('is one smooth shape, not a row of bars', async () => {
    const n: FileNode = { name: 'lied.mp3', size: 1000, time: 0 };
    mount(() => h(Audio, { n, folder: '/Musik', sibs: [n], compact: true }));
    await nextTick();
    const wave = document.querySelector('.cv-wave')!;
    expect(wave.querySelectorAll('i')).toHaveLength(0);
    expect(wave.querySelectorAll('svg path')).toHaveLength(2);
    expect(wave.querySelector('svg.played path')!.getAttribute('d')).toBe(wave.querySelector('svg:not(.played) path')!.getAttribute('d'));
  });

  it('draws its outline as one closed curve through every peak, mirrored around the middle', () => {
    const d = outline([0.2, 0.8, 0.5, 0.4]);
    expect(d.match(/M/g)).toHaveLength(1);
    expect(d.startsWith('M0 -0.2')).toBe(true);
    expect(d).toContain('L3 -0.4');
    expect(d).toContain('L3 0.4');
    expect(d.endsWith('0 0.2Z')).toBe(true);
    expect(d).toMatch(/Q/);
  });
});
