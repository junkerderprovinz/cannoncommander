<script setup lang="ts">
// The Info tile as every app of the workshop has it: Version, Components, Help and About.
import { componentText, type ComponentRow, type UpdateRoute, type UpdateState } from '@glimstone/core';
import { InfoComponentsCard, InfoHelpCard } from '@glimstone/vue';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { admin, type AppSettings, type Modules, type System, type Tool, type UpdateCheck, type UpdateNow } from '@/api/admin';
import { run } from '@/core/actions';
import { glyphComponent } from '@/core/glyphs';
import { toast } from '@/core/toast';
import { c } from '@/features/config/shared';
import { language } from '@/i18n';
import AboutCard from '../AboutCard.vue';
import { unseen } from '../help';
import { bugReport, DISCORD, DOCS, REPO } from '../support';
import VersionCard from '../VersionCard.vue';

const sys = ref<System | null>(null), app = ref<AppSettings | null>(null);
const words = computed(() => componentText(language()));
onMounted(() => {
  admin.system().then((s) => { sys.value = s; }, () => {});
  admin.app().then((a) => { app.value = a; }, () => {});
  // The container answers 404: its helper programs come with the image.
  admin.modules().then((m) => { mods.value = m; if (m.running) follow(); }, () => {});
});


const plain = (v?: string) => v?.replace(/^v/, '') ?? '';
const open = (url: string) => window.open(url, '_blank', 'noopener');

// Only the desktop app outside a Flatpak can put a new version in place itself. Everywhere else the one switch stands
// refused with the reason, and a check by hand still works.
const refused = computed(() => {
  if (!sys.value) return undefined;
  if (sys.value.deployment !== 'desktop') return c('app.autoUpdateTip');
  return sys.value.flatpak ? c('app.autoUpdateFlatpakTip') : undefined;
});
const autoUpdate = computed({
  get: () => (app.value && sys.value && !refused.value ? app.value.updates.autoUpdate : undefined),
  set: (on: boolean | undefined) => {
    app.value!.updates.autoUpdate = !!on;
    admin.saveApp({ updates: { autoUpdate: !!on } }).then(() => toast(c('saved')), () => toast(c('notSaved'), 'warn'));
  },
});

const latest = ref<UpdateCheck | null>(null);
const checked = ref<UpdateState>({ kind: 'unchecked' });
const asked = ref<UpdateNow | null>(null);
// A check nobody pressed for stays quiet when GitHub does not answer. Looking again after a failed update starts afresh.
async function check(quiet = false) {
  if (!asked.value?.running) asked.value = null;
  checked.value = { kind: 'checking' };
  const got = await admin.checkUpdate().catch(() => null);
  latest.value = got;
  if (!got) checked.value = quiet ? { kind: 'unchecked' } : { kind: 'failed', reason: c('app.noAnswer') };
  else checked.value = got.updateAvailable ? { kind: 'available', version: plain(got.latest) } : { kind: 'current', checkedAt: new Date() };
}
// Once as the page opens while the switch is on, and once more when it is turned on. A copy that cannot update itself
// still looks once, so its card can say a new version is out.
watch(autoUpdate, (on) => { if (on) void check(true); });
watch(refused, (why, before) => { if (why && !before) void check(true); });

// The desktop app outside a Flatpak puts a new version in place itself, on Update now too, and restarts into it. Any
// other copy is updated the way it came, which its release page explains.
const installs = computed(() => sys.value?.deployment === 'desktop' && !sys.value.flatpak);
const route = computed<UpdateRoute>(() => (installs.value ? 'install' : 'guide'));
const failures = { noTask: 'app.updateNoTask', denied: 'app.updateDenied', nothingNewer: 'app.updateNothingNewer', unsigned: 'app.updateUnsigned', failed: 'app.updateFailed' };
const state = computed<UpdateState>(() => {
  const ready = asked.value?.ready || latest.value?.ready;
  if (ready) return { kind: 'ready', version: plain(ready) };
  const now = asked.value;
  // The scheduled task that updates the copy installed for all users tells nobody how far it has come.
  if (now?.running) return now.fraction < 0 ? { kind: 'checking' } : { kind: 'downloading', percent: Math.round(now.fraction * 100) };
  if (now?.failed) return { kind: 'failed', reason: c(failures[now.failed]) };
  return checked.value;
});
let updatePoll: number | undefined;
function followUpdate() {
  window.clearTimeout(updatePoll);
  updatePoll = window.setTimeout(async () => {
    const got = await admin.updateProgress().catch(() => null);
    if (got) asked.value = got;
    if (!got || got.running) followUpdate();
  }, 1000);
}
async function updateNow() {
  asked.value = await admin.updateNow().catch((): UpdateNow => ({ running: false, fraction: 0, failed: 'failed' }));
  if (asked.value.running) followUpdate();
}
// An update started before the page opened is still shown.
watch(installs, (on) => {
  if (on) admin.updateProgress().then((u) => { if (u.running) { asked.value = u; followUpdate(); } }, () => {});
});
onUnmounted(() => window.clearTimeout(updatePoll));
const releasePage = computed(() => latest.value?.releaseUrl || `${REPO}/releases/latest`);
// A new version's notes are not in this build, so they open on its release page, which also stays the way to it when
// Update now fails.
function whatsNew() {
  if (latest.value?.updateAvailable || state.value.kind === 'ready') open(releasePage.value);
  else run('whatsNew');
}

// The helper programs the server runs. The desktop app fetches a missing one with the others of its version.
const mods = ref<Modules | null>(null);
const fetchable = (t?: Tool) => !!mods.value?.offered && !t?.available && !t?.checking;
let poll: number | undefined;
function follow() {
  window.clearTimeout(poll);
  poll = window.setTimeout(async () => {
    const got = await admin.modules().catch(() => null);
    if (got) mods.value = got;
    if (got?.running) follow();
    else if (got?.failed) toast(c('info.fetchFailed'), 'warn');
  }, 1000);
}
async function fetchModules() {
  const got = await admin.fetchModules().catch(() => null);
  if (!got) { toast(c('info.fetchFailed'), 'warn'); return; }
  mods.value = got;
  follow();
}
onUnmounted(() => window.clearTimeout(poll));

// What a helper's row says beside its number, and the one thing to do about a missing one.
function helper(name: string, tool: Tool | undefined, hint: string, where: Pick<ComponentRow, 'repoUrl' | 'releasePage'>): ComponentRow {
  const row: ComponentRow = { name, kind: 'tool', hint, version: plain(tool?.version), ...(tool?.version ? where : {}) };
  if (tool?.checking) return { ...row, status: c('integrations.checking') };
  if (tool?.available) return tool.version ? row : { ...row, version: tool.path ?? '' };
  if (!fetchable(tool)) return { ...row, status: c('integrations.notFound'), tone: 'warn' };
  if (mods.value?.ready) return { ...row, action: { label: c('info.fetched'), labelKey: 'IconRefresh', onClick: () => void admin.restart() } };
  if (mods.value?.running) return { ...row, status: c('info.fetching', { n: Math.round(mods.value.fraction * 100) }) };
  return { ...row, action: { label: c('info.download'), labelKey: 'IconDownload', onClick: () => void fetchModules() } };
}
const rows = computed<ComponentRow[]>(() => {
  if (!sys.value) return [];
  const { tools, deployment, parleyport, installer } = sys.value;
  const list = [
    helper('ffmpeg', tools.ffmpeg, c('info.ffmpegTip'), { releasePage: 'https://ffmpeg.org/download.html#releases' }),
    helper('7-Zip', tools['7zz'], c('info.sevenZipTip'), { repoUrl: 'https://github.com/ip7z/7zip' }),
    helper('MuPDF', tools.mutool, c('info.mupdfTip'), { releasePage: 'https://mupdf.com/releases' }),
    helper('Ghostscript', tools.gs, c('info.ghostscriptTip'), { repoUrl: 'https://github.com/ArtifexSoftware/ghostpdl-downloads' }),
  ];
  // The desktop app mounts no remotes, so its modules bring no rclone to fetch, and a RAR it finds is the computer's own.
  if (deployment !== 'desktop') {
    list.push(helper('rclone', tools.rclone, c('info.rcloneTip'), { repoUrl: 'https://github.com/rclone/rclone' }));
    // RARLAB builds it for x86-64 Linux alone, so the ARM image comes without it.
    if (tools.rar?.available) list.push(helper('RAR', tools.rar, c('info.rarTip'), { releasePage: 'https://www.rarlab.com/download.htm' }));
  }
  if (installer) list.push({ name: 'PommelPorter', kind: 'installer', hint: words.value.componentsCard.installer, version: plain(installer), repoUrl: 'https://github.com/junkerderprovinz/pommelporter' });
  list.push({ name: 'ParleyPort', hint: c('info.parleyportTip'), version: plain(parleyport), repoUrl: 'https://github.com/junkerderprovinz/parleyport' });
  return list;
});
// The card says which version waits, so its button needs no number.
const versionText = computed(() => ({ ...words.value.versionCard, restart: () => c('app.restartNow') }));

// The handbook opens in its window inside the app, every other link in the browser.
const reach = (url: string) => (url === DOCS ? run('docs') : open(url));
</script>

<template>
  <VersionCard
    v-model:auto-update="autoUpdate"
    :text="versionText"
    name="CannonCommander"
    :version="plain(sys?.version)"
    :repo-url="REPO"
    :route="route"
    :state="state"
    :auto-refused="refused"
    :on-check="() => void check()"
    :on-update="() => void updateNow()"
    :on-restart="() => void admin.restart()"
    :guide-url="releasePage"
    :on-whats-new="whatsNew"
    :unseen="unseen(sys?.version ?? '')"
    :open-url="open"
  />
  <InfoComponentsCard :text="words.componentsCard" name="CannonCommander" :rows="rows" :open-url="open" />
  <InfoHelpCard
    :text="{
      title: c('info.help'), hint: c('info.helpHint'), report: c('info.helpText'), repoButton: 'GitHub', discordButton: 'Discord',
      mailButton: '', mailSubject: '', manual: c('info.docs'), manualSub: c('info.open'), bugReport: c('info.bug'), bugReportSub: c('info.download'),
    }"
    :repo-url="REPO"
    :repo-glyph="glyphComponent('IconGithub')"
    :discord-url="DISCORD"
    :discord-glyph="glyphComponent('IconDiscord')"
    :manual-url="DOCS"
    :manual-glyph="glyphComponent('IconManual')"
    :on-bug-report="bugReport"
    :bug-glyph="glyphComponent('IconDiagnostics')"
    :open-url="reach"
  />
  <AboutCard />
</template>
