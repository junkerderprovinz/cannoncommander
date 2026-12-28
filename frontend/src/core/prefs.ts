// Settings per user. The copy in localStorage paints the first frame right; the server's copy follows and wins.
import {
  applyAccent, applyDisco, applyGlyphs, applyLayout, applyLight, applyMotion, applyRainbow, applyShape, applyTone, applyToneStrength,
  DEFAULT_ACCENT, DEFAULT_GLYPHS, DEFAULT_LABEL_MODE, DEFAULT_LAYOUT, DEFAULT_LIGHT, DEFAULT_TONE_STRENGTH, labelModeChanged, RAINBOW, setLabelMode,
  setSystemAccent, storageKey,
} from '@glimstone/core';
import { reactive } from 'vue';

export const PREFS_KEY = 'cannoncommander-prefs';
// An empty language has not been picked yet, and the browser's language stands for it until someone picks one.

export const DEFAULT_PREFS = {
  theme: 'system', accent: DEFAULT_ACCENT, tone: '', toneStrength: DEFAULT_TONE_STRENGTH as string, shape: 'round', motion: 'subtle', light: DEFAULT_LIGHT as string, glyphs: DEFAULT_GLYPHS as string, layout: DEFAULT_LAYOUT as string,
  quietToasts: false,
  labelsButtons: DEFAULT_LABEL_MODE, labelsSidebar: DEFAULT_LABEL_MODE, labelsTabs: DEFAULT_LABEL_MODE,
  rainbow: false, reactive: false, rotate: false, rotateSeed: 0, disco: false, tabOrder: [] as string[],
  palette: [...RAINBOW], jobMode: 'serial', newsSeen: [] as string[],
  speedCap: 0, parityWait: true, notifyDone: false, notifyUnraid: false, notifyAfter: 60,
  columns: ['name', 'size', 'modified'], colWidths: {} as Record<string, number>,
  density: 'medium', showHidden: false, showSystem: false, showExt: true, syncBrowse: false, folderSizes: true, foldersFirst: true, liveRefresh: true, dblclick: 'open', clickSelect: false, desktopStyle: '', fkeys: false, side: true, dual: true,
  quickview: false, sidePane: false, confirmDelete: true, keepJobWindow: false, jobDetails: false, trash: true, trashDays: 30, language: '', region: '', dateFormat: 'short', startFolder: '', restoreSession: true, session: null as unknown, editorWrap: false, editorVim: false,
  folderViews: {} as Record<string, string>, folderGroups: {} as Record<string, string>, folderTiles: {} as Record<string, number>, usageColours: 'type',
  folderColumns: {} as Record<string, { columns: string[]; widths?: Record<string, number> }>,
  driveNames: {} as Record<string, string>, hiddenPlaces: [] as string[],
};
export type Prefs = typeof DEFAULT_PREFS & Record<string, unknown>;

// A stored single colour mode or label mode maps onto the split prefs.
export function migratePrefs(saved: Record<string, unknown>) {
  if (saved.colorMode) {
    saved.rainbow = saved.colorMode === 'rainbow';
    saved.reactive = saved.colorMode === 'reactive';
    delete saved.colorMode;
  }
  if (saved.labels) {
    for (const a of ['Buttons', 'Sidebar', 'Tabs']) saved['labels' + a] ??= saved.labels;
    delete saved.labels;
  }
  return saved;
}

function stored(): Record<string, unknown> {
  try { return migratePrefs(JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')); } catch { return {}; }
}

// GlimStone keeps the system's colour from the last start, so a page set to it opens in it before the source answers.
try { setSystemAccent(localStorage.getItem(storageKey('system-accent')) ?? undefined); } catch { /* the default shows until then */ }

const kept = stored();
export const prefs = reactive({ ...structuredClone(DEFAULT_PREFS), ...kept }) as Prefs;

// Nothing kept in this browser or on the server: somebody opening the app for the first time.
let fresh = !Object.keys(kept).length;
export const firstVisit = () => fresh;

let saveToServer: ((p: Prefs) => void) | null = null;
export const onPrefsSaved = (fn: (p: Prefs) => void) => { saveToServer = fn; };

export function setPref(key: string, value: unknown) {
  prefs[key] = value;
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* private mode keeps the choice for this visit */ }
  applyPrefs();
  saveToServer?.(prefs);
}

export function mergeServerPrefs(server: Record<string, unknown>) {
  if (Object.keys(server).length) fresh = false;
  Object.assign(prefs, migratePrefs({ ...server }));
  applyPrefs();
}

export function applyPrefs(r: HTMLElement = document.documentElement) {
  // Without a theme of its own the page is left to GlimStone's stylesheet, which follows the system as it changes.
  if (prefs.theme === 'system') delete r.dataset.theme;
  else r.dataset.theme = prefs.theme;
  applyAccent(prefs.accent);
  applyTone(prefs.tone || undefined);
  applyToneStrength(prefs.toneStrength);
  applyShape(prefs.shape);
  applyMotion(prefs.motion);
  applyLight(prefs.light);
  applyGlyphs(prefs.glyphs);
  applyLayout(prefs.layout);
  r.dataset.density = prefs.density;
  setLabelMode('buttons', prefs.labelsButtons);
  setLabelMode('sidebar', prefs.labelsSidebar);
  setLabelMode('tabs', prefs.labelsTabs);
  labelModeChanged();
  // Reactive is a way of showing the rainbow, so it does nothing without it, and rotation shifts the palette instead of spinning it.
  applyRainbow({ on: prefs.rainbow, reactive: prefs.reactive, rotate: prefs.rotate, seed: prefs.rotateSeed, palette: prefs.palette });
  r.toggleAttribute('data-reactive', prefs.rainbow && prefs.reactive);
  applyDisco(prefs.disco);
}
