// The colour the accent row offers as the system's. Firefox and Safari report it; Chromium answers with a fixed colour
// of its own and counts as no source. The desktop app asks its shell instead, see desktop.ts, since WebView2 is
// Chromium.
import { setSystemAccent, watchBrowserAccent } from '@glimstone/core';

export default function setup() {
  if (!import.meta.env.DESKTOP) watchBrowserAccent(setSystemAccent);
}
