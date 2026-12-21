<script setup lang="ts">
// The Info tile as every app of the workshop has it: Version, Components, Help and About.
import { componentText, type ComponentRow, type UpdateRoute, type UpdateState } from '@glimstone/core';
import { InfoComponentsCard, InfoHelpCard } from '@glimstone/vue';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { admin, type AppSettings, type Modules, type System, type Tool, type UpdateCheck } from '@/api/admin';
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

// The card's sub line says the summary is on the clipboard for a moment after the press.
const copied = ref(false);
let copiedTimer: ReturnType<typeof setTimeout> | undefined;
async function report() {
  if (!(await bugReport())) return;
  copied.value = true;
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => { copied.value = false; }, 1800);
}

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
// A check nobody pressed for stays quiet when GitHub does not answer.
async function check(quiet = false) {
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

const state = computed<UpdateState>(() => (latest.value?.ready ? { kind: 'ready', version: plain(latest.value.ready) } : checked.value));
// The desktop app restarts into a version it has put in place. Short of that, a new version is installed the way the
// copy came, which its release page explains.
const route = computed<UpdateRoute>(() => (state.value.kind === 'ready' ? 'install' : 'guide'));
const releasePage = computed(() => latest.value?.releaseUrl || `${REPO}/releases/latest`);
// A new version's notes are not in this build, so they open on its release page.
function whatsNew() {
  if (state.value.kind === 'available' || state.value.kind === 'ready') open(releasePage.value);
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
onUnmounted(() => { window.clearTimeout(poll); clearTimeout(copiedTimer); });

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
  const tools = sys.value?.tools;
  if (!tools) return [];
  return [
    helper('rclone', tools.rclone, c('info.rcloneTip'), { repoUrl: 'https://github.com/rclone/rclone' }),
    helper('ffmpeg', tools.ffmpeg, c('info.ffmpegTip'), { releasePage: 'https://ffmpeg.org/download.html#releases' }),
    helper('7-Zip', tools['7zz'], c('info.sevenZipTip'), { repoUrl: 'https://github.com/ip7z/7zip' }),
    helper('MuPDF', tools.mutool, c('info.mupdfTip'), { releasePage: 'https://mupdf.com/releases' }),
    helper('Ghostscript', tools.gs, c('info.ghostscriptTip'), { repoUrl: 'https://github.com/ArtifexSoftware/ghostpdl-downloads' }),
  ];
});
// GlimStone's own words for its row end without a full stop, which every (i) here has.
const componentsText = computed(() => ({ ...words.value.componentsCard, design: c('info.glimstoneTip') }));

// The handbook opens in its window inside the app, every other link in the browser.
const reach = (url: string) => (url === DOCS ? run('docs') : open(url));
</script>

<template>
  <VersionCard
    v-model:auto-update="autoUpdate"
    :text="words.versionCard"
    name="CannonCommander"
    :version="plain(sys?.version)"
    :repo-url="REPO"
    :route="route"
    :state="state"
    :auto-refused="refused"
    :on-check="() => void check()"
    :on-restart="() => void admin.restart()"
    :guide-url="releasePage"
    :on-whats-new="whatsNew"
    :unseen="unseen()"
    :open-url="open"
  />
  <InfoComponentsCard :text="componentsText" name="CannonCommander" :rows="rows" :open-url="open" />
  <InfoHelpCard
    :text="{
      title: c('info.help'), hint: c('info.helpHint'), report: c('info.helpText'), repoButton: 'GitHub', discordButton: 'Discord',
      mailButton: '', mailSubject: '', manual: c('info.docs'), manualSub: c('info.open'), bugReport: c('info.bug'), bugReportSub: copied ? c('info.summaryCopied') : c('info.download'),
    }"
    :repo-url="REPO"
    :repo-glyph="glyphComponent('IconGithub')"
    :discord-url="DISCORD"
    :discord-glyph="glyphComponent('IconDiscord')"
    :manual-url="DOCS"
    :manual-glyph="glyphComponent('IconManual')"
    :on-bug-report="report"
    :bug-glyph="glyphComponent('IconDiagnostics')"
    :open-url="reach"
  />
  <AboutCard />
</template>
