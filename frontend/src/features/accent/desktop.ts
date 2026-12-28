// The desktop app reads the system's accent in its shell, from the registry, `defaults` or the settings portal.
import { setSystemAccent } from '@glimstone/core';
import { call } from '@/api/client';

const read = () => call<{ accent: string }>('/window/accent').then((r) => setSystemAccent(r.body?.accent || undefined), () => {});

// No event tells the page that the colour changed, and somebody who changed it comes back from the system's settings.
export function followShellAccent() {
  void read();
  addEventListener('focus', read);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void read(); });
}

export default followShellAccent;
