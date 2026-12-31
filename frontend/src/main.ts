import '@glimstone/core/tokens.css';
import './styles/fonts';
import './styles/app.css';
import './styles/shell.css';
import './styles/files.css';
import { applyOled, storedOled } from '@glimstone/core';
import { createPinia } from 'pinia';
import { createApp, h, watch } from 'vue';
import { api, ApiError } from '@/api/client';
import { connect, disconnect } from '@/api/sse';
import { installAnnouncer } from '@/core/announce';
import { coverKeys, installKeyboard } from '@/core/keyboard';
import { lazyComponent } from '@/core/lazy';
import { bindDefaults } from '@/core/keymap';
import { installNav } from '@/core/nav';
import { applyPrefs, mergeServerPrefs, onPrefsSaved, prefs } from '@/core/prefs';
import { installTips } from '@/core/tips';
import { toast } from '@/core/toast';
import ToastHost from '@/core/ToastHost.vue';
import { loadHost } from '@/core/host';
import { followBuild } from '@/core/newBuild';
import { registerView } from '@/core/views';
import { loadFeatures } from '@/features';
import { registerFileActions } from '@/files/actions';
import FilesView from '@/files/FilesView.vue';
import { installDragDrop } from '@/files/dnd';
import { filesKey, installJumpReset, typingClaims } from '@/files/keys';
import { setLanguage, setRegion, useLocales } from '@/i18n';
import { onQuickLookPage } from '@/features/quicklook/bridge';
import { keepConsentQuery, onConsentPage } from '@/pages/consent';
import SettingsPage from '@/pages/SettingsPage.vue';
import { useClipboard } from '@/stores/clipboard';
import { useJobs } from '@/stores/jobs';
import { usePanels } from '@/stores/panels';
import { watchWidth } from '@/shell/state';
import { installSignOut, session, takeNote } from '@/signin';
import SignInPage from '@/signin/SignInPage.vue';
import { useUser } from '@/stores/user';
import type { Me } from '@/api/types';
import App from './App.vue';

applyPrefs();
applyOled(storedOled());
useLocales(import.meta.glob('./i18n/locales/*.json', { import: 'default' }));
setLanguage(prefs.language);
watch(() => prefs.language, setLanguage);
setRegion(prefs.region);
watch(() => prefs.region, setRegion);
installTips();

// Nobody signed in sees only the sign in, so the file manager starts with a session or not at all.
function startSignIn() {
  createApp({ render: () => [h(SignInPage), h(ToastHost)] }).mount('#root');
}

function startApp(me?: Me) {
  const app = createApp(App).use(createPinia());
  // The panels start in the user's home folder, so who it is has to be known first.
  if (me) useUser().me = me;
  registerView('files', { component: FilesView, key: filesKey, claims: typingClaims });
  registerView('settings', { page: true, component: SettingsPage });
  bindDefaults();
  usePanels();
  registerFileActions();
  installDragDrop();
  installJumpReset();
  installSignOut();
  loadFeatures();
  installKeyboard();
  coverKeys(() => session.out);
  installAnnouncer();
  installNav();
  watchWidth();
  useUser().load();
  void loadHost();

  let saving: ReturnType<typeof setTimeout> | undefined;
  onPrefsSaved((p) => {
    clearTimeout(saving);
    saving = setTimeout(() => api.savePrefs(p).catch(() => {}), 800);
  });
  connect();
  watch(() => session.out, (out) => (out ? disconnect() : connect()));
  followBuild(() => session.out || !!useClipboard().clip || useJobs().running.length > 0);

  app.mount('#root');
  const note = takeNote();
  if (note) toast(note);
  if (import.meta.env.VITE_E2E === '1') import('./e2e/shim').then((m) => m.installShim());
}

// The server's copy of the settings wins over the browser's and names the start folder, so it is read before the
// panels pick their folders. Without an answer the browser's copy stands.
async function start(me?: Me) {
  mergeServerPrefs(await api.prefs().catch(() => ({})));
  startApp(me);
}

function startConsent() {
  const ConsentPage = lazyComponent(() => import('@/pages/ConsentPage.vue'));
  createApp({ render: () => [h(ConsentPage), h(ToastHost)] }).mount('#root');
}

// Only a clear 401 means signed out. A server that cannot say, as with the fixture's older parts, gets the app. The
// consent page needs a session too, so somebody signed out signs in first and lands on it again.
const signedOut = (e: unknown) => e instanceof ApiError && e.status === 401;
if (import.meta.env.DESKTOP && onQuickLookPage()) {
  void import('@/features/quicklook/page').then((m) => m.startQuickLook());
} else if (onConsentPage()) {
  keepConsentQuery();
  api.me().then(startConsent, (e) => (signedOut(e) ? startSignIn() : startConsent()));
} else {
  api.me().then(start, (e) => (signedOut(e) ? startSignIn() : start()));
}
