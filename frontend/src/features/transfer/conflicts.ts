// The conflict window, before a transfer for every name the check found, and during one for the name a job asks about.
import { reactive, watch } from 'vue';
import type { Choice, Job, JobConflict } from '@/api/ops';
import { toast } from '@/core/toast';
import { cancelBtn, type FootButton, holdOpen, win, type WinEntry } from '@/core/windows';
import { t } from '@/i18n';
import { useJobs } from '@/stores/jobs';
import ConflictsBody from './ConflictsBody.vue';
import { CHOICES, pick } from './rules';

// One name at a time: a button in the foot answers it and goes on to the next. With the switch for the rest on, the
// button answers every name left, and Nur Neuere ersetzen joins the buttons. A running job may still meet names
// later, so it offers the switch for its only one too. A move offers Ersetzen first, since what is moved usually comes
// to take the place of what is there.
function conflictWindow(conflicts: JobConflict[], dest: string, kind: string, onAnswer: (choice: Record<string, Choice>, all: Choice | null) => void, onLeave: () => void, later = false, hold?: WinEntry[]) {
  const first: Choice = kind === 'move' ? 'replace' : 'both';
  const st = reactive({ at: 0, all: false });
  const choice: Record<string, Choice> = {};
  let answered = false;
  const forAll = () => st.all && (later || conflicts.length - st.at > 1);
  function answer(v: Choice, label: string) {
    const all = forAll(), rest = all ? conflicts.slice(st.at) : [conflicts[st.at]!];
    for (const c of rest) choice[c.key] = pick(v, c);
    if (st.at + rest.length < conflicts.length) {
      st.at += rest.length;
      return false;
    }
    answered = true;
    if (hold) holdOpen(w, label, hold);
    onAnswer(choice, all ? v : null);
    return !hold;
  }
  const button = ([v, label, g]: readonly [Choice, string, string]): FootButton => ({ label, g, primary: v === first, run: () => answer(v, label) });
  const foot = (): FootButton[] => [
    cancelBtn(),
    ...(forAll() ? [button(['newer', t('transfer.choice.newer'), 'IconUpdate'])] : []),
    ...CHOICES().map(button),
  ];
  const w = win({
    title: t('transfer.conflicts'), house: 'choice', cls: 'cf-win', body: ConflictsBody, props: { conflicts, dest, st, later }, foot: foot(),
    onClose: () => { if (!answered) onLeave(); },
  });
  watch(() => [st.at, st.all], () => { w.foot = foot(); }, { flush: 'sync' });
  return w;
}

// Resolves to an answer per conflict key, or null when the window was left without one. With hold the answered window
// stays in front until whoever collects hold closes it.
export const resolveConflicts = (conflicts: JobConflict[], dest: string, kind = 'copy', hold?: WinEntry[]) => new Promise<Record<string, Choice> | null>((resolve) => {
  conflictWindow(conflicts, dest, kind, (choice) => resolve(choice), () => resolve(null), false, hold);
});

// A job that meets a name on its way waits; leaving the window keeps it waiting, the jobs window can answer later.
const asking = new Set<string>();
export function askRunning(job: Job, conflict: JobConflict) {
  if (asking.has(job.id + conflict.key)) return;
  asking.add(job.id + conflict.key);
  const done = () => asking.delete(job.id + conflict.key);
  conflictWindow([conflict], job.dest || '', job.kind, (choice, all) => {
    done();
    useJobs().decide(job, conflict.key, all ?? choice[conflict.key]!, !!all).catch((e) => toast(e.message, 'warn'));
  }, done, true);
}
