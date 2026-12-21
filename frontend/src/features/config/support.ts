// Where help comes from, and the bug report: the server's diagnostics report, without passwords, keys or credentials,
// to attach to an issue, and its summary to paste into it, both from one press.
import { copyText } from '@glimstone/core';
import { admin, type System } from '@/api/admin';
import { toast } from '@/core/toast';
import { c } from '@/features/config/shared';

export const REPO = 'https://github.com/junkerderprovinz/cannoncommander';
export const DOCS = 'https://junkerderprovinz.github.io/cannoncommander/';
export const DISCORD = 'https://discord.gg/derwJMJtb2';

// A release carries the desktop app under names without the version, as release.yml attaches them. A build between
// releases cannot know which release has them.
export function desktopAsset(sys: Pick<System, 'version' | 'release'> | null, file: string): string | undefined {
  if (!sys?.release) return undefined;
  return `${REPO}/releases/download/v${sys.version.replace(/^v/, '')}/cannoncommander-${file}`;
}

// The summary is fetched and copied first, while the press still lets the page write to the clipboard, and the
// report downloads after it either way. The answer says whether the summary reached the clipboard.
export async function bugReport(): Promise<boolean> {
  let copied = false;
  try {
    copied = await copyText(await admin.diagnosticsSummary());
  } catch (e) {
    toast(e instanceof Error && e.message ? e.message : c('info.bugFailed'), 'fault');
  }
  try {
    const { blob, name } = await admin.diagnostics();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(c('info.bugSaved', { name }));
  } catch (e) {
    toast(e instanceof Error && e.message ? e.message : c('info.bugFailed'), 'fault');
  }
  return copied;
}
