// In the desktop app on Windows and Linux the quick look opens in a window of its own, which can go anywhere on the
// screen and onto another one. This page stays in charge of it: it says what the window shows, opens and closes it,
// and takes the keys pressed in it. The window's page shows the file and tells the app its shape; see page.ts.
import { computed, watch } from 'vue';
import { call, json } from '@/api/client';
import { on } from '@/api/sse';
import { prefs, setPref } from '@/core/prefs';
import { usePanels } from '@/stores/panels';
import { type FromLook, openChannel, type Shown, type ToLook } from './bridge';
import { quickKey } from './keys';
import { look } from './state';

const setOpen = (open: boolean) => call('/window/quicklook', json('PUT', { open })).catch(() => {});

export function followInWindow() {
  const F = usePanels();
  const channel = openChannel();
  const shown = computed<Shown | null>(() => {
    const k = look.open ? F.cursorEntry() : undefined;
    if (!k) return null;
    // A copy without the store's proxy, which a channel cannot carry.
    return { file: JSON.parse(JSON.stringify(k)), folder: k.at || F.T().path, i: F.T().cursor + 1, n: F.entries().length, info: !!prefs.quickInfo };
  });
  const tell = () => channel.postMessage((shown.value ? { type: 'show', ...shown.value } : { type: 'hide' }) satisfies ToLook);
  watch(shown, tell);
  watch(() => !!shown.value, (open) => { void setOpen(open); });
  channel.onmessage = ({ data }: MessageEvent<FromLook>) => {
    if (data.type === 'hello') tell();
    else if (data.type === 'key') quickKey(data.key);
    else if (data.type === 'close') look.open = false;
    // The pinned window keeps its file, so the look closes here and the next one opens in a new window.
    else if (data.type === 'pin') void call('/window/quicklook/pin', { method: 'POST' }).catch(() => {}).then(() => { look.open = false; });
    else if (data.type === 'top') setPref('quickTop', !prefs.quickTop);
  };
  // The app hides the window itself when the system closes it or the app's window goes to the tray.
  on('desktop.quicklookClosed', () => { look.open = false; });
  // A window unpinned follows the list again, from the file at the cursor.
  on('desktop.quicklookUnpinned', () => {
    look.open = true;
    tell();
  });
  look.windowed = true;
  // The window loads now, hidden, so the first look opens at once.
  void setOpen(false);
}

export default async function setup() {
  if (await call('/window/quicklook').then(() => true, () => false)) followInWindow();
}
