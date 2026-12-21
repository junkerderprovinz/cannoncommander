// Where help comes from, and the bug report: one text from the server, without passwords, keys or credentials, to
// paste into an issue.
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

// The answer says whether the report reached the clipboard.
export async function bugReport(): Promise<boolean> {
  try {
    if (await copyText(await admin.diagnostics())) return true;
    toast(c('info.copyRefused'), 'fault');
  } catch (e) {
    toast(e instanceof Error && e.message ? e.message : c('info.bugFailed'), 'fault');
  }
  return false;
}
