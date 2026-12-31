// A page left open across an update of the server runs the old build until it is loaded again. It compares itself with
// what the server hands out at the start, since a browser may restore a page from its cache, and after every reconnect.
import { on } from '@/api/sse';
import { reload } from '@/signin/leave';
import { typing } from './keyboard';
import { view } from './views';
import { winStack } from './windows';

const KEY = 'cannoncommander-build';
const scriptOf = (doc: Document) => doc.querySelector('script[type="module"][src*="/assets/"]')?.getAttribute('src');

async function newerBuild() {
  const own = scriptOf(document);
  if (!own) return;
  const res = await fetch(import.meta.env.BASE_URL, { cache: 'no-store' });
  const served = scriptOf(new DOMParser().parseFromString(await res.text(), 'text/html'));
  return served !== own ? served : undefined;
}

// held says whether the tab holds something a reload would lose. The page loads again as soon as nothing is in the way.
export function followBuild(held: () => boolean) {
  let waiting: ReturnType<typeof setInterval> | undefined;
  const busy = () => !!winStack.length || view.id !== 'files' || typing(document.activeElement) || held();

  async function check() {
    const newer = await newerBuild();
    clearInterval(waiting);
    // A cache on the way that still hands out the old page would otherwise have it load again and again.
    if (!newer || sessionStorage.getItem(KEY) === newer) return;
    const update = () => {
      if (busy()) return;
      clearInterval(waiting);
      sessionStorage.setItem(KEY, newer);
      reload();
    };
    waiting = setInterval(update, 1000);
    update();
  }
  const look = () => { check().catch(() => {}); };

  const off = on('resync', look);
  look();
  return () => {
    off();
    clearInterval(waiting);
  };
}
