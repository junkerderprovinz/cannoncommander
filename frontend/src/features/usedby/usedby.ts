// The containers and VMs that would lose a folder or file to a move, rename or delete. The windows only tell, they
// never wait for the answer, and a server that cannot say counts as nobody using anything.
import { type PathUser, usedby } from '@/api/usedby';
import { t } from '@/i18n';

export async function usersOf(paths: string[]): Promise<PathUser[]> {
  const found = await usedby.of(paths).catch(() => ({}));
  const out: PathUser[] = [];
  for (const u of Object.values(found).flat()) {
    if (!out.some((o) => o.kind === u.kind && o.name === u.name && o.at === u.at)) out.push(u);
  }
  return out;
}

export const userLine = (u: PathUser) => t(`usedby.${u.kind}`, { name: u.name, at: u.at });
