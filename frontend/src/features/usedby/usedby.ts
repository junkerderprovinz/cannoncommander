// The containers and VMs that would lose a folder or file to a move, rename or delete. A server that cannot say counts
// as nobody using anything.
import { type PathUser, usedby } from '@/api/usedby';
import { cancelBtn, win } from '@/core/windows';
import { t } from '@/i18n';
import HouseBody from '@/ui/house/HouseBody.vue';
import { scene } from '@/ui/house/scenes';

export async function usersOf(paths: string[]): Promise<PathUser[]> {
  const found = await usedby.of(paths).catch(() => ({}));
  const out: PathUser[] = [];
  for (const u of Object.values(found).flat()) {
    if (!out.some((o) => o.kind === u.kind && o.name === u.name && o.at === u.at)) out.push(u);
  }
  return out;
}

export const userLine = (u: PathUser) => t(`usedby.${u.kind}`, { name: u.name, at: u.at });

// A rename or a move that has no window of its own asks once when a container or VM uses all of what it takes away.
// Something that only lies inside a mounted folder goes ahead. It answers whether to go on.
export async function goOnAnyway(paths: string[], title: string, head: string, verb: string, g: string) {
  const users = (await usersOf(paths)).filter((u) => u.holds);
  return !users.length || new Promise<boolean>((resolve) => {
    win({
      title, house: 'scene', body: HouseBody, props: { head, art: scene('unsaved'), users },
      foot: [cancelBtn(), { label: verb, g, primary: true, run: () => { resolve(true); } }],
      onClose: () => resolve(false),
    });
  });
}
