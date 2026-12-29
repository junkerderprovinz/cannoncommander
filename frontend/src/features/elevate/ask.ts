// The question for administrator rights, and the changes that answer at once instead of running as a job: renaming,
// creating and saving from the editor. A system that refuses them asks here, and they go again with the rights.
import { ApiError } from '@/api/client';
import { host } from '@/core/host';
import { toast } from '@/core/toast';
import { t } from '@/i18n';
import { houseAsk } from '@/ui/house/ask';
import { scene } from '@/ui/house/scenes';

export function askRights(kind: string, what: string, run: () => unknown, onClose?: () => void) {
  return houseAsk({
    art: scene('elevate'),
    head: t('elevate.title'),
    sub: `${t(`elevate.text.${kind}`, { what })} ${t(host.os === 'windows' ? 'elevate.howWindows' : 'elevate.howLinux')}`,
    verb: t('elevate.go'),
    g: 'IconShieldOn',
    run,
    onClose,
  });
}

const codeOf = (e: unknown) => (e instanceof ApiError ? e.problem?.code : undefined);

// elevated makes a change the person already agreed to give the rights for. It answers null once it has told them that
// the rights were not given or did not help. where is what stays as it was then.
export async function elevated<T>(where: string, change: (elevate: true) => Promise<T>): Promise<T | null> {
  try {
    return await change(true);
  } catch (e) {
    const code = codeOf(e);
    if (code !== 'elevationDeclined' && code !== 'denied') throw e;
    toast(t(code === 'denied' ? 'elevate.refused' : 'elevate.declined', { what: where }), 'warn');
    return null;
  }
}

// orElevated makes a change, and with administrator rights if the system refuses it and the person agrees. It answers
// null when nothing changed and the person knows why.
export async function orElevated<T>(kind: 'rename' | 'create' | 'save', what: string, where: string, change: (elevate?: true) => Promise<T>): Promise<T | null> {
  try {
    return await change();
  } catch (e) {
    if (!host.desktop || codeOf(e) !== 'denied') throw e;
  }
  const agreed = await new Promise<boolean>((resolve) => { askRights(kind, what, () => resolve(true), () => resolve(false)); });
  return agreed ? elevated(where, change) : null;
}

// making is orElevated for a new entry in a folder.
export const making = <T>(folder: string, name: string, make: (elevate?: true) => Promise<T>) =>
  orElevated('create', name, folder.split('/').pop() || folder, make);
