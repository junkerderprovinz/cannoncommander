import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';
import { host } from '@/core/host';
import * as toasts from '@/core/toast';
import { winStack } from '@/core/windows';
import { addMessages } from '@/i18n';
import { orElevated } from './ask';
import de from './de.json';
import en from './en.json';

addMessages('elevate', { de, en });

const refusal = (code: string) => new ApiError(403, { type: 'about:blank', title: 'Forbidden', status: 403, code });
const goOn = () => { winStack[0]!.foot.find((f) => f.primary)!.run!(document.body); winStack[0]!.close(); };

beforeEach(() => {
  Object.assign(host, { desktop: true, os: 'windows' });
  winStack.splice(0);
});
afterEach(() => {
  Object.assign(host, { desktop: false, os: '' });
  vi.restoreAllMocks();
});

describe('orElevated', () => {
  it('asks nothing when the change goes through', async () => {
    expect(await orElevated('rename', 'a.txt', 'a.txt', async () => 'made')).toBe('made');
    expect(winStack).toHaveLength(0);
  });

  it('asks for the rights after a refusal and makes the change with them', async () => {
    const change = vi.fn(async (elevate?: boolean) => { if (!elevate) throw refusal('denied'); return 'made'; });
    const got = orElevated('rename', 'a.txt', 'a.txt', change);
    await vi.waitFor(() => expect(winStack).toHaveLength(1));
    expect(winStack[0]!.props!.head).toBe('Administratorrechte nötig');
    expect(winStack[0]!.props!.sub).toMatch(/^Um a\.txt umzubenennen, brauchst du Administratorrechte\. .*Windows/);
    goOn();
    expect(await got).toBe('made');
    expect(change.mock.calls).toEqual([[], [true]]);
  });

  it('leaves everything as it is when the question is put away', async () => {
    const change = vi.fn(async () => { throw refusal('denied'); });
    const got = orElevated('create', 'Neu', 'Programme', change);
    await vi.waitFor(() => expect(winStack).toHaveLength(1));
    winStack[0]!.close();
    expect(await got).toBeNull();
    expect(change).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['elevationDeclined', 'Alles klar, ohne Administratorrechte bleibt Programme, wie es war.'],
    ['denied', 'Auch mit Administratorrechten kommt CannonCommander nicht an Programme heran.'],
  ])('says so once when the change ends in %s', async (code, said) => {
    const toast = vi.spyOn(toasts, 'toast').mockImplementation(() => undefined as never);
    const got = orElevated('create', 'Neu', 'Programme', async (elevate) => { throw refusal(elevate ? code : 'denied'); });
    await vi.waitFor(() => expect(winStack).toHaveLength(1));
    goOn();
    expect(await got).toBeNull();
    expect(toast.mock.calls).toEqual([[expect.stringContaining(said), 'warn']]);
  });

  it('hands on every other error, and every refusal of a server', async () => {
    await expect(orElevated('rename', 'a', 'a', async () => { throw refusal('exists'); })).rejects.toThrow();
    host.desktop = false;
    await expect(orElevated('rename', 'a', 'a', async () => { throw refusal('denied'); })).rejects.toThrow();
    expect(winStack).toHaveLength(0);
  });
});
