// A window that starts a job stays open and shows it to the end, and a job started without one gets a window of its
// own. Only the way to the background puts it away while it runs. Unless the person keeps it open, a job that went well
// closes it by itself; one that failed always leaves it open with the result. A window that showed a route shows the
// job on that route.
import { markRaw, watch } from 'vue';
import type { Job } from '@/api/ops';
import { prefs } from '@/core/prefs';
import { closeBtn, type FootButton, win, type WinEntry, winStack } from '@/core/windows';
import { t } from '@/i18n';
import { useJobs } from '@/stores/jobs';
import { usePanels } from '@/stores/panels';
import type { Route } from '@/ui/house/HouseBody.vue';
import DetailsToggle from './DetailsToggle.vue';
import JobBody from './JobBody.vue';
import RouteJob from './RouteJob.vue';

export { toggleDetails } from './details';

const opensTarget = (j: Job) => (j.kind === 'copy' || j.kind === 'move') && !!j.dest;

export const jobWindow = (title: string) => win({ title, body: JobBody });
// A job still in a window says there itself how it ended, so its toast is only for one that went to the background.
export const inWindow = (j: Job) => winStack.some((w) => (w.body === JobBody || w.body === RouteJob) && w.props?.id === j.id);

// What a window that shows a job does once the job ended: its own buttons after a success, its own way to try again,
// and whether the job may run on without it.
export interface JobEnds { done?: () => FootButton[]; retry?: () => unknown; background?: boolean }

export function jobFoot(j: Job, how: JobEnds = {}): FootButton[] {
  const jobs = useJobs();
  const now = () => jobs.find(j.id) ?? j;
  const keep = (run: () => unknown) => () => { void run(); return false; };
  const going: FootButton[] = [
    ...(how.background === false ? [] : [{ label: t('jobs.background'), g: 'IconWindowMinimise', wayOut: true }]),
    { label: t('jobs.cancel'), g: 'IconClose', run: keep(() => jobs.cancel(now())) },
  ];
  switch (j.state) {
    case 'running':
      return [...going, { label: t('jobs.pause'), g: 'IconPause', primary: true, run: keep(() => jobs.pause(now())) }];
    case 'paused':
      return [...going, { label: t('jobs.resume'), g: 'IconPlay', primary: true, run: keep(() => jobs.pause(now())) }];
    case 'done':
      return how.done?.() ?? [{ ...closeBtn(), primary: true }];
    case 'failed':
    case 'cancelled':
      return [closeBtn(), { label: t('jobs.retry'), g: 'IconRefresh', primary: true, run: keep(how.retry ?? (() => jobs.retry(now()))) }];
    default:
      return going;
  }
}

// Keeps the foot of a window with a body of its own in step with the job it shows, for as long as the window is open.
export function footFollows(w: WinEntry, job: () => Job | undefined, how: JobEnds = {}) {
  const stop = watch(() => job()?.state, () => {
    if (!winStack.includes(w)) return stop();
    const j = job();
    if (j) w.foot = jobFoot(j, how);
  }, { immediate: true, flush: 'sync' });
}

export function followJob(w: WinEntry, job: Job, route = w.props?.route as Route | undefined) {
  const jobs = useJobs();
  const now = () => jobs.find(job.id) ?? job;
  const foot = (j: Job) => jobFoot(j, { done: () => [
    ...(opensTarget(j) ? [{ label: t('jobs.openTarget'), g: 'IconFolderOpen', run: () => { void usePanels().go(j.dest!); } }] : []),
    { ...closeBtn(), primary: true },
  ] });
  const through = () => now().state === 'done' && !now().failedItems && prefs.keepJobWindow !== true;
  // The job may be through before its window takes it up, and the window may have been closed while the job started.
  if (through() || !winStack.includes(w)) return w.close();
  Object.assign(w, { startBody: markRaw(DetailsToggle), wide: false, full: false, closeOnBackdrop: false }, route
    ? { body: markRaw(RouteJob), props: { id: job.id, route }, house: 'route', cls: undefined }
    : { body: markRaw(JobBody), props: { id: job.id }, cls: 'xwin' });
  const stop = watch(() => now().state, () => {
    if (!winStack.includes(w)) return stop();
    if (through()) {
      stop();
      return w.close();
    }
    w.foot = foot(now());
  }, { immediate: true, flush: 'sync' });
}
