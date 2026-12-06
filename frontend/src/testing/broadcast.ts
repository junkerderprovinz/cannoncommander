// jsdom has no BroadcastChannel. This one delivers to the other channels of the same name in this page, after the
// current task, as the browser does between pages.
export class FakeBroadcastChannel {
  static open = new Set<FakeBroadcastChannel>();
  onmessage: ((e: MessageEvent) => void) | null = null;

  constructor(readonly name: string) { FakeBroadcastChannel.open.add(this); }

  postMessage(data: unknown) {
    const copy = structuredClone(data);
    for (const c of FakeBroadcastChannel.open) {
      if (c !== this && c.name === this.name) setTimeout(() => c.onmessage?.(new MessageEvent('message', { data: copy })));
    }
  }

  close() { FakeBroadcastChannel.open.delete(this); }
}
