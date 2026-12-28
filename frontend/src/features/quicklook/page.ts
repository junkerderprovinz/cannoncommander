// The quick look's own window in the desktop app loads the app on ?view=quicklook, which shows the quick look and
// nothing else; see QuickLookWindow.vue.
import './quicklook.css';
import { createPinia } from 'pinia';
import { createApp, h } from 'vue';
import { api } from '@/api/client';
import { loadHost } from '@/core/host';
import MenuHost from '@/core/MenuHost.vue';
import { mergeServerPrefs, PREFS_KEY } from '@/core/prefs';
import ToastHost from '@/core/ToastHost.vue';
import { addFeatureTexts } from '@/features';
import { followShellAccent } from '@/features/accent/desktop';
import QuickLookWindow from './QuickLookWindow.vue';

export async function startQuickLook() {
  addFeatureTexts();
  void loadHost();
  followShellAccent();
  mergeServerPrefs(await api.prefs().catch(() => ({})));
  // The app's window keeps the settings in the browser's storage, so a new theme or language reaches this page too.
  addEventListener('storage', (e) => { if (e.key === PREFS_KEY && e.newValue) mergeServerPrefs(JSON.parse(e.newValue)); });
  // The web view's own menu offers Back and Reload, which mean nothing here.
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  createApp({ render: () => [h(QuickLookWindow), h(MenuHost), h(ToastHost)] }).use(createPinia()).mount('#root');
}
