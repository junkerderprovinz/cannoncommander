import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addMessages, setLanguage } from '@/i18n';
import de from './de.json';
import en from './en.json';
import { bugReport } from './support';

const { api, toast } = vi.hoisted(() => ({
  api: { diagnostics: vi.fn() },
  toast: vi.fn(),
}));
vi.mock('@/api/admin', async (original) => {
  const real = await original<typeof import('@/api/admin')>();
  return { ...real, admin: { ...real.admin, ...api } };
});
vi.mock('@/core/toast', () => ({ toast }));

const writeText = vi.fn(async () => {});

beforeEach(() => {
  addMessages('config', { de, en });
  setLanguage('en');
  vi.clearAllMocks();
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  URL.createObjectURL = vi.fn(() => 'blob:report');
  URL.revokeObjectURL = vi.fn();
});

describe('the bug report', () => {
  it('downloads the whole report and copies nothing', async () => {
    api.diagnostics.mockResolvedValue({ blob: new Blob(['zip']), name: 'report.zip' });
    await bugReport();
    expect(api.diagnostics).toHaveBeenCalledOnce();
    expect(URL.createObjectURL).toHaveBeenCalledOnce();
    expect(writeText).not.toHaveBeenCalled();
    expect(toast.mock.calls).toEqual([['report.zip is in your downloads']]);
  });

  it("shows the server's refusal in its own words", async () => {
    api.diagnostics.mockRejectedValue(new Error('set a login password first'));
    await bugReport();
    expect(toast).toHaveBeenCalledWith('set a login password first', 'fault');
  });
});
