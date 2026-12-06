// What the app's window and the quick look's own window say to each other in the desktop app. Both pages come from
// the same server and share the web view's profile, so a BroadcastChannel reaches from one to the other without a
// round trip through the server.
import type { FileNode } from '@/features/viewer/kinds';

export interface Shown { file: FileNode; folder: string; i: number; n: number; info: boolean }

// From the app's window: the file to show, or nothing.
export type ToLook = ({ type: 'show' } & Shown) | { type: 'hide' };
// From the quick look's window: it has loaded and wants the file, a key pressed in it, or its close button.
export type FromLook = { type: 'hello' } | { type: 'key'; key: string } | { type: 'close' };

export const openChannel = () => new BroadcastChannel('cannoncommander-quicklook');

export const onQuickLookPage = () => new URLSearchParams(location.search).get('view') === 'quicklook';
