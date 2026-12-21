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
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});

describe('the bug report', () => {
  it('copies the whole report with one press and says it is copied', async () => {
    const report = '## CannonCommander diagnostics\n\n<details><summary>log.txt</summary>';
    api.diagnostics.mockResolvedValue(report);
    expect(await bugReport()).toBe(true);
    expect(writeText).toHaveBeenCalledWith(report);
    expect(toast).not.toHaveBeenCalled();
  });

  it("shows the server's refusal in its own words", async () => {
    api.diagnostics.mockRejectedValue(new Error('set a login password first'));
    expect(await bugReport()).toBe(false);
    expect(toast).toHaveBeenCalledWith('set a login password first', 'fault');
  });

  it('says so when the browser keeps the report off the clipboard', async () => {
    writeText.mockRejectedValueOnce(new Error('denied'));
    Object.defineProperty(document, 'execCommand', { value: () => false, configurable: true });
    api.diagnostics.mockResolvedValue('## CannonCommander diagnostics');
    expect(await bugReport()).toBe(false);
    expect(toast).toHaveBeenCalledWith('The browser did not let the report onto the clipboard. Press Bug report again.', 'fault');
  });
});
