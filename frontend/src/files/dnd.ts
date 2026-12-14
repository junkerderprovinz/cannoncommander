// Dragging rows onto a folder, a tab, a piece of the path, the sidebar or the other panel copies them. Shift moves and
// Alt links, and a badge at the pointer says which, following the keys while the drag goes on. A folder under the drag
// only lights up as the target and never opens. Folders dropped on the shortcuts card become shortcuts, put between two
// of them where they land on the edge of a row, and a shortcut dragged along the card pushes the others aside on its
// way. Files dragged in from outside go to the upload. In the desktop app they are files on the same computer instead:
// they go onto the folder under the pointer, and rows dragged out of the window reach the desktop or any other program
// as the files themselves.
import { nextTick } from 'vue';
import { tools } from '@/api/tools';
import type { Bookmark } from '@/api/types';
import { run } from '@/core/actions';
import { glyph } from '@/core/glyphs';
import { host } from '@/core/host';
import { dialMs, moving } from '@/core/motion';
import { toast } from '@/core/toast';
import { prefs } from '@/core/prefs';
import { view } from '@/core/views';
import { plural, t } from '@/i18n';
import { usePanels } from '@/stores/panels';
import { useUser } from '@/stores/user';
import { pinFolders, saveBookmarks } from './bookmarks';
import type { Entry } from './entries';
import { inArchive, join, nativePath } from './paths';
import { carriesLink, linkIn, saveLink } from './weblink';

// A target with pin takes the drag as shortcuts at that place in the list, and line marks the row it goes beside.
interface Target { el: Element; dest: string; pin?: number; line?: [Element, 'pin-before' | 'pin-after'] }
interface Drag { from: number; items: Entry[]; folder: string; op: DragOp; native?: boolean }

export type DragOp = 'copy' | 'move' | 'link';
type Keys = Pick<KeyboardEvent, 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey'>;

// Ctrl copies, Shift moves, Alt or Ctrl with Shift links. A Mac has its own keys: Option copies, Command moves and both
// together link. Without a key, or where a link cannot go, a drag copies.
export function dragOp(k: Keys, mac: boolean, linkable: boolean): DragOp {
  if (linkable && (mac ? k.altKey && k.metaKey : k.altKey || (k.ctrlKey && k.shiftKey))) return 'link';
  if (mac ? k.altKey : k.ctrlKey) return 'copy';
  return k.shiftKey || (mac && k.metaKey) ? 'move' : 'copy';
}
const onMac = () => host.os === 'darwin' || /^Mac/.test(navigator.platform);
const OPS: Record<DragOp | 'pin', [label: string, glyph: string]> = {
  copy: ['transfer.copy', 'IconCopy'], move: ['transfer.move', 'IconMove'], link: ['transfer.symlink', 'IconLink'], pin: ['side.pinDrop', 'IconPin'],
};

// The window of the desktop app hands over dropped files through the hooks of Wails' runtime. The page defines them
// itself, since the runtime would come from the page's own server, and says it is ready, after which the window
// calls them.
interface WailsHooks {
  invoke?: (msg: string) => void;
  handlePlatformFileDrop?: (paths: string[], x: number, y: number) => void;
  handleDragEnter?: () => void;
  handleDragOver?: (x: number, y: number) => void;
  handleDragLeave?: () => void;
}
type WebView = { postMessageWithAdditionalObjects?: (msg: string, objs: unknown[]) => void };
const shellOf = () => window as unknown as { _wails?: WailsHooks; chrome?: { webview?: WebView } };

export function installDragDrop() {
  const F = usePanels();
  let drag: Drag | null = null;
  // A shortcut dragged along its card, and the order it came from.
  let shift: { b: Bookmark; was: Bookmark[] } | null = null;
  // A drag that just ended, for the drop of its own files that the window on Linux reports a moment later.
  let ended: { drag: Drag; at: number } | null = null;
  // Drops on Windows wait here for their paths, which come back from the window after the page passed it the files.
  const waiting: { dest: string; how: 'copy' | 'move' | 'auto' }[] = [];
  let badge: HTMLElement | null = null;
  function showOp(op: DragOp | 'pin', x: number, y: number) {
    if (!badge) badge = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'drag-op glim-card' }));
    if (badge.dataset.op !== op) {
      const [label, g] = OPS[op], d = glyph(g);
      badge.dataset.op = op;
      badge.innerHTML = `<svg viewBox="${d.viewBox}" fill="currentColor" aria-hidden="true">${d.svg}</svg><span></span>`;
      badge.querySelector('span')!.textContent = t(label);
    }
    badge.style.translate = `${x + 14}px ${y + 18}px`;
  }
  const hideOp = () => { badge?.remove(); badge = null; };
  const linkable = (d: Drag, dest: string) => !inArchive(dest) && !inArchive(d.folder) && d.items.every((k) => !inArchive(k.at || ''));
  async function linkHere(d: Drag, dest: string) {
    try {
      for (const k of d.items) await tools.symlink(join(k.at || d.folder, k.name), join(dest, k.name));
      toast(plural(d.items.length, 'transfer.symlinked'), 'ok');
    } catch (e) {
      toast((e as Error).message, 'warn');
    }
  }
  function land(d: Drag, tgt: Target, op: DragOp) {
    if (tgt.pin !== undefined) pinFolders(paths(d), tgt.pin);
    else if (op === 'link') void linkHere(d, tgt.dest);
    else F.transfer(op, d.items, tgt.dest, d.folder);
  }

  const panelOf = (el: Element | null) => (el ? +(el as HTMLElement).dataset.panel! : F.active);
  // Only folders of the app's own drag become shortcuts. The outer quarters of a shortcut's row put them beside it, the
  // middle copies into its folder, and anywhere else on the card adds them at the end.
  function pinTarget(at: (sel: string) => Element | null, d: Drag | null, y: number): Target | null {
    const card = at('.side-pins');
    if (!card || !d?.items.every((k) => k.dir)) return null;
    const row = at('.bm-row');
    if (row) {
      const r = row.getBoundingClientRect(), i = +row.querySelector<HTMLElement>('[data-bm]')!.dataset.bm!;
      if (y < r.top + r.height / 4) return { el: card, dest: '', pin: i, line: [row, 'pin-before'] };
      if (y > r.bottom - r.height / 4) return { el: card, dest: '', pin: i + 1, line: [row, 'pin-after'] };
    }
    return at('[data-go]') ? null : { el: card, dest: '', pin: useUser().bookmarks.length };
  }
  // Inside the app a drag skips its own folder and its own rows; one from outside lands on any folder.
  function dropTarget(el: Element | null, d: Drag | null, y: number): Target | null {
    const at = (sel: string) => el?.closest?.(sel) ?? null;
    const pin = pinTarget(at, d, y);
    if (pin) return pin;
    const panelEl = at('.panel[data-panel]'), panel = panelOf(panelEl);
    const row = at('.row.dir') as HTMLElement | null;
    if (row && panelEl) {
      const k = F.entries(panel)[+row.dataset.idx!];
      if (k && !d?.items.some((x) => x.name === k.name && (x.at || '') === (k.at || ''))) {
        const dest = join(k.at || F.T(panel).path, k.name);
        return { el: row, dest };
      }
    }
    const tab = at('[data-tab]') as HTMLElement | null;
    if (tab && panelEl) {
      return { el: tab, dest: F.P(panel).tabs[+tab.dataset.tab!]!.path };
    }
    const go = at('[data-go]') as HTMLElement | null;
    if (go) return { el: go, dest: go.dataset.go! };
    const list = at('.list');
    if (list && (!d || panel !== d.from)) return { el: list, dest: F.T(panel).path };
    return null;
  }
  const MARKS = ['dragover', 'drop', 'pin-before', 'pin-after'];
  const clearDrop = () => document.querySelectorAll(MARKS.map((m) => '.' + m).join()).forEach((x) => x.classList.remove(...MARKS));
  // The marks stay while the target does, so the glow of a drop zone keeps its rhythm.
  function hover(tgt: Target | null) {
    if (!tgt) return clearDrop();
    const look = tgt.pin !== undefined || tgt.el.classList.contains('list') ? 'dragover' : 'drop';
    if (tgt.el.classList.contains(look) && (!tgt.line || tgt.line[0].classList.contains(tgt.line[1]))) return;
    clearDrop();
    tgt.el.classList.add(look);
    tgt.line?.[0].classList.add(tgt.line[1]);
  }
  // The rows a new order pushes aside slide to their places.
  function reorder(change: () => void) {
    const rows = [...document.querySelectorAll<HTMLElement>('.bm-row')], before = rows.map((x) => x.getBoundingClientRect().top);
    change();
    const ms = dialMs('--motion-control-dur');
    if (!moving() || !ms) return;
    void nextTick(() => rows.forEach((x, i) => {
      const dy = before[i]! - x.getBoundingClientRect().top;
      if (dy) x.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: ms, easing: 'ease-out' });
    }));
  }
  // The dragged shortcut trades places with the one under the pointer once the pointer is past that row's middle.
  function shiftOver(s: NonNullable<typeof shift>, el: Element, y: number) {
    const row = el.closest('.bm-row');
    if (!row) return;
    const to = +row.querySelector<HTMLElement>('[data-bm]')!.dataset.bm!, r = row.getBoundingClientRect(), mid = r.top + r.height / 2;
    const list = useUser().bookmarks, at = list.indexOf(s.b);
    if (to === at || (to > at ? y < mid : y > mid)) return;
    reorder(() => list.splice(to, 0, list.splice(at, 1)[0]!));
  }
  function shiftBack(s: NonNullable<typeof shift>) {
    const list = useUser().bookmarks;
    if (list.every((b, i) => b === s.was[i])) return;
    reorder(() => list.splice(0, list.length, ...s.was));
  }
  // Chromium sends no drop once the dragged row has moved in the page, so the order shown when the drag ends is kept.
  function endShift() {
    if (!shift) return;
    if (useUser().bookmarks.some((b, i) => b !== shift!.was[i])) saveBookmarks();
    document.querySelector('.bm-dragging')?.classList.remove('bm-dragging');
    shift = null;
  }
  function endDrag() {
    endShift();
    if (drag && !drag.native) ended = { drag, at: Date.now() };
    drag = null;
    clearDrop();
    hideOp();
  }
  const paths = (d: Drag) => d.items.map((k) => join(k.at || d.folder, k.name));

  document.addEventListener('dragstart', (e) => {
    const pinned = (e.target as Element).closest?.('.bm-row');
    if (pinned) {
      const list = useUser().bookmarks, b = list[+pinned.querySelector<HTMLElement>('[data-bm]')!.dataset.bm!]!;
      shift = { b, was: [...list] };
      e.dataTransfer!.effectAllowed = 'move';
      e.dataTransfer!.setData('text/plain', b.path);
      pinned.classList.add('bm-dragging');
      return;
    }
    const row = (e.target as Element).closest?.<HTMLElement>('.row');
    const panelEl = row?.closest<HTMLElement>('.panel[data-panel]');
    if (!row || !panelEl || view.id !== 'files') return;
    F.active = +panelEl.dataset.panel!;
    const tab = F.T(), k = F.entries()[+row.dataset.idx!];
    if (!k) return;
    if (!tab.marked.has(k.name)) tab.marked = new Set([k.name]);
    drag = { from: F.active, items: F.sel(), folder: tab.path, op: dragOp(e, onMac(), false) };
    const onDisk = host.desktop && !inArchive(tab.path) && drag.items.every((k) => !inArchive(k.at || ''));
    // WebView2 drags only within the page, and a WebKitGTK drag cannot be read by GTK 4 programs such as Nautilus, so
    // there the system's own drag carries the files, inside the window as well, where the page sees it like any other
    // and drops it the usual way.
    if (onDisk && (host.os === 'windows' || host.os === 'linux')) {
      e.preventDefault();
      const d = drag;
      d.native = true;
      void Promise.resolve(run('dragOut', paths(d))).finally(() => { if (drag === d) endDrag(); });
      return;
    }
    e.dataTransfer!.effectAllowed = 'all';
    e.dataTransfer!.setData('text/plain', drag.items.map((x) => x.name).join('\n'));
    // Elsewhere the webview hands a URI list on to the system, where file managers take it as files.
    if (onDisk) e.dataTransfer!.setData('text/uri-list', paths(drag).map((p) => 'file://' + encodeURI(nativePath(p, false)).replace(/[?#]/g, encodeURIComponent)).join('\r\n'));
  });
  document.addEventListener('dragover', (e) => {
    if (shift) {
      if (!(e.target as Element).closest?.('.side-pins')) return shiftBack(shift);
      e.preventDefault();
      e.dataTransfer!.dropEffect = 'move';
      shiftOver(shift, e.target as Element, e.clientY);
      return;
    }
    const files = [...(e.dataTransfer?.types || [])].includes('Files');
    if (!drag && files && !host.desktop) {
      const list = (e.target as Element).closest?.('.list');
      if (!list) return;
      e.preventDefault();
      clearDrop();
      list.classList.add('dragover');
      return;
    }
    const outside = !drag && (files || carriesLink(e.dataTransfer));
    const tgt = dropTarget(e.target as Element, drag, e.clientY);
    hover(drag || outside ? tgt : null);
    if (!tgt || (!drag && !outside)) return hideOp();
    e.preventDefault();
    // Files from another program are always taken as a copy there, so it never deletes them after a move: the app
    // moves them itself where it should. A link from a web page becomes a shortcut, which is a copy as well.
    if (!drag) {
      e.dataTransfer!.dropEffect = 'copy';
      return;
    }
    if (tgt.pin !== undefined) {
      e.dataTransfer!.dropEffect = 'link';
      showOp('pin', e.clientX, e.clientY);
      return;
    }
    drag.op = dragOp(e, onMac(), linkable(drag, tgt.dest));
    e.dataTransfer!.dropEffect = drag.op;
    showOp(drag.op, e.clientX, e.clientY);
  });
  document.addEventListener('dragend', endDrag);
  document.addEventListener('drop', (e) => {
    clearDrop();
    if (shift) {
      if ((e.target as Element).closest?.('.side-pins')) e.preventDefault();
      return;
    }
    const files = e.dataTransfer?.files, shell = shellOf().chrome?.webview;
    if (host.desktop && !drag && files?.length && shell?.postMessageWithAdditionalObjects) {
      e.preventDefault();
      const tgt = dropTarget(e.target as Element, null, e.clientY);
      if (!tgt) return;
      waiting.push({ dest: tgt.dest, how: e.shiftKey ? 'move' : e.ctrlKey ? 'copy' : 'auto' });
      shell.postMessageWithAdditionalObjects(`file:drop:${Math.round(e.clientX)}:${Math.round(e.clientY)}`, [...files]);
      return;
    }
    const list = (e.target as Element).closest?.('.list');
    if (!drag && list && files?.length) {
      e.preventDefault();
      F.active = panelOf(list.closest('.panel[data-panel]'));
      run('uploadFiles', [...files], F.T().path);
      return;
    }
    const link = !drag && !files?.length ? linkIn(e.dataTransfer) : null;
    if (link) {
      e.preventDefault();
      const tgt = dropTarget(e.target as Element, null, e.clientY);
      if (tgt) void saveLink(link, tgt.dest);
      return;
    }
    if (!drag) return;
    e.preventDefault();
    const d = drag, tgt = dropTarget(e.target as Element, d, e.clientY);
    if (!d.native) drag = null;
    hideOp();
    if (tgt) land(d, tgt, dragOp(e, onMac(), linkable(d, tgt.dest)));
  });

  // The window's side of a drop. On Windows the page passed it the files and gets back their paths. On Linux the
  // window takes every drop with files itself, the app's own drags too, and the page only learns where it landed.
  function dropped(list: string[], x: number, y: number) {
    clearDrop();
    const next = waiting.shift();
    if (next) {
      run('dropIn', list, next.dest, next.how);
      return;
    }
    const own = drag ?? (ended && Date.now() - ended.at < 3000 ? ended.drag : null);
    const el = document.elementFromPoint(x, y);
    if (own && list.length === own.items.length) {
      endDrag();
      ended = null;
      const tgt = dropTarget(el, own, y);
      if (tgt) land(own, tgt, own.op);
      return;
    }
    const tgt = dropTarget(el, null, y);
    if (tgt) run('dropIn', list, tgt.dest, 'auto');
  }
  const wails = (shellOf()._wails ??= {});
  Object.assign(wails, {
    handlePlatformFileDrop: dropped,
    handleDragEnter: () => {},
    handleDragOver: (x: number, y: number) => { if (!drag) hover(dropTarget(document.elementFromPoint(x, y), null, y)); },
    handleDragLeave: () => { if (!drag) clearDrop(); },
  } satisfies WailsHooks);
  const ready = () => wails.invoke?.('wails:runtime:ready');
  if (wails.invoke) ready();
  else window.addEventListener('wails:runtime-config-ready', ready, { once: true });

  // On a phone only one panel fits; a sideways swipe over the list switches to the other one.
  let swipe: { x: number; y: number } | null = null;
  document.addEventListener('touchstart', (e) => {
    swipe = view.id === 'files' && prefs.dual && (e.target as Element).closest?.('.panel') && e.touches[0] ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    const end = e.changedTouches[0];
    if (!swipe || !end || !matchMedia('(max-width: 1100px)').matches) return;
    const dx = end.clientX - swipe.x, dy = end.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) / 2) return;
    F.active = 1 - F.active;
  });
}
