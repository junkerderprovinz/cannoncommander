// Going on with administrator rights in the desktop app. A copy, move, delete, restore or undo that the system refused
// for lack of rights gets the question the Explorer asks, and Fortsetzen runs the refused items again through a helper
// that the system starts after its own prompt. A job refused as a whole, such as a move into a new folder that could
// not be made, goes on with all its open items. What the system refuses even then is told so, since the rights would
// not help a second time.
import { type Job, type JobItem, ops } from '@/api/ops';
import { host } from '@/core/host';
import { toast } from '@/core/toast';
import { houseAsk } from '@/ui/house/ask';
import { scene } from '@/ui/house/scenes';
import { objects } from '@/features/jobs/label';
import { t } from '@/i18n';
import { useJobs } from '@/stores/jobs';
import { ELEVATABLE } from './answers';

export default function setup() {
  useJobs().onEnded((j) => {
    if (host.desktop && j.state === 'failed' && ELEVATABLE.includes(j.kind)) void offer(j);
  });
}

const nameOf = (i: JobItem) => i.name || i.path.split('/').pop()!;
const whatOf = (some: JobItem[]) => (some.length === 1 ? nameOf(some[0]!) : objects(some.length));

async function offer(j: Job) {
  const items = (await ops.job(j.id).catch(() => null))?.items ?? [];
  const failed = (code: string) => items.filter((i) => i.state === 'failed' && i.errorCode === code);
  const said = failed('elevationDeclined');
  if (said.length) {
    toast(t('elevate.declined', { what: whatOf(said) }), 'warn');
    return;
  }
  const open = items.filter((i) => i.state === 'pending' || i.state === 'running');
  const refusedBy = (code: string) => (failed(code).length ? failed(code) : j.errorCode === code ? open : []);
  const refused = refusedBy('deniedElevated');
  if (refused.length) {
    toast(t('elevate.refused', { what: whatOf(refused) }), 'warn');
    return;
  }
  const denied = refusedBy('denied');
  if (!denied.length) return;
  const what = whatOf(denied);
  houseAsk({
    art: scene('elevate'),
    head: t('elevate.title'),
    sub: `${t(`elevate.text.${j.kind}`, { what })} ${t(host.os === 'windows' ? 'elevate.howWindows' : 'elevate.howLinux')}`,
    verb: t('elevate.go'),
    g: 'IconShieldOn',
    run: async () => {
      try {
        useJobs().upsert(await ops.jobStep(j.id, 'elevate'));
      } catch (e) {
        toast((e as Error).message, 'warn');
      }
    },
  });
}
