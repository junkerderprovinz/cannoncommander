import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bugReport } from './support';

const { api, toast } = vi.hoisted(() => ({
  api: { diagnostics: vi.fn(), diagnosticsSummary: vi.fn() },
  toast: vi.fn(),
}));
vi.mock('@/api/admin', async (original) => {
  const real = await original<typeof import('@/api/admin')>();
  return { ...real, admin: { ...real.admin, ...api } };
});
vi.mock('@/core/toast', () => ({ toast }));

const order: string[] = [];
const writeText = vi.fn(async () => { order.push('copy'); });

beforeEach(() => {
  vi.clearAllMocks();
  order.length = 0;
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  URL.createObjectURL = vi.fn(() => 'blob:report');
  URL.revokeObjectURL = vi.fn();
  api.diagnostics.mockImplementation(async () => { order.push('download'); return { blob: new Blob(['zip']), name: 'report.zip' }; });
});

describe('the bug report', () => {
  it('copies the summary before it downloads the report, and says the summary is copied', async () => {
    api.diagnosticsSummary.mockResolvedValue('## CannonCommander diagnostics');
    expect(await bugReport()).toBe(true);
    expect(writeText).toHaveBeenCalledWith('## CannonCommander diagnostics');
    expect(order).toEqual(['copy', 'download']);
  });

  it('still downloads the report when the summary is refused, and says why', async () => {
    api.diagnosticsSummary.mockRejectedValue(new Error('set a login password first'));
    expect(await bugReport()).toBe(false);
    expect(order).toEqual(['download']);
    expect(toast).toHaveBeenCalledWith('set a login password first', 'fault');
  });
});
