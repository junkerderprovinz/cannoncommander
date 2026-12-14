// Hochladen per button, and files dropped onto a panel from the desktop.
import { computed, reactive, watch } from 'vue';
import type { Job } from '@/api/ops';
import { action } from '@/core/actions';
import { closeBtn, type FootButton, win, type WinEntry, winStack } from '@/core/windows';
import { jobFoot } from '@/features/jobs/follow';
import { placeName } from '@/features/jobs/label';
import { t, tl } from '@/i18n';
import { useJobs } from '@/stores/jobs';
import { usePanels } from '@/stores/panels';
import { end } from '@/ui/house/scenes';
import { addFiles, retryFailed, Up } from './queue';
import UploadBody from './UploadBody.vue';
import './upload.css';

let open: WinEntry | null = null;
const st = reactive({ path: '/', job: '' });
const settled = (j?: Job) => !j || j.state === 'cancelled' || (j.state === 'done' && !j.failedItems);
watch(() => Up.job?.id, (id) => { st.job = id ?? ''; });

function uploadWindow(path: string) {
  st.path = path;
  if (open) return open;
  Up.shown = true;
  st.job = settled(Up.job ?? undefined) ? '' : Up.job!.id;
  const jobs = useJobs();
  const pick = (id: string) => (el: HTMLElement) => { el.querySelector<HTMLInputElement>(id)?.click(); return false; };
  const idle: FootButton[] = [closeBtn(), { label: t('upload.pickFolder'), g: 'IconFolder', run: pick('#cu-din') }, { label: t('upload.pickFiles'), g: 'IconFile', primary: true, run: pick('#cu-in') }];
  const ends = { from: end('computer'), to: end('folder') };
  const route = computed(() => ({ ...ends, fromLabel: t('upload.device'), toLabel: placeName(st.path) }));
  const w = win({
    title: t('upload.title'), house: 'route', body: UploadBody, props: reactive({ st, route }), foot: idle, closeOnBackdrop: false,
    onClose: () => { open = null; Up.shown = false; },
  });
  open = w;
  const job = () => (st.job ? jobs.find(st.job) : undefined);
  // An upload that left files behind offers to send them again, like one that failed.
  const stop = watch(() => [st.job, job()?.state, job()?.failedItems], () => {
    if (!winStack.includes(w)) return stop();
    const j = job();
    w.foot = settled(j) ? idle : jobFoot(j!.state === 'done' ? { ...j!, state: 'failed' } : j!, { retry: retryFailed });
  }, { immediate: true, flush: 'sync' });
  return w;
}

export default function setup() {
  const F = usePanels();
  action('upload', { label: tl('upload.title'), g: 'IconUpload', needs: 'writable', run: () => uploadWindow(F.T().path) });
  action('uploadFiles', { label: tl('upload.title'), g: 'IconUpload', hidden: true, run: (files: File[], path: string) => {
    uploadWindow(path);
    return addFiles(files, path);
  } });
}
