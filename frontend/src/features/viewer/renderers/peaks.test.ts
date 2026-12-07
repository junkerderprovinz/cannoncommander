import { describe, expect, it, vi } from 'vitest';

const songPeaks = vi.fn();
vi.mock('../content', async (real) => ({ ...(await real<object>()), songPeaks: (...a: unknown[]) => songPeaks(...a) }));
const { bars, realPeaks } = await import('./peaks');


describe('the wave of a song', () => {
  it('draws one bar per peak, mirrored around the middle', () => {
    expect(bars([1, 0.5])).toBe('M0.15 -1h0.7V1h-0.7ZM1.15 -0.5h0.7V0.5h-0.7Z');
  });

  it('takes the real loudness from the server, however large the song', async () => {
    songPeaks.mockResolvedValue([1, 0]);
    const got = await realPeaks('/Musik/mix.flac', 900 * 1024 * 1024, 2);
    expect(songPeaks).toHaveBeenCalledWith('/Musik/mix.flac', 2);
    expect(got![0]).toBe(1);
    expect(got![1]).toBeGreaterThan(0);
    expect(got![1]).toBeLessThan(0.05);
  });

  it('keeps its stand-in when neither the server nor the browser can read the song', async () => {
    songPeaks.mockRejectedValue(new Error('noFFmpeg'));
    expect(await realPeaks('/Musik/gross.flac', 900 * 1024 * 1024, 2)).toBeNull();
  });
});
