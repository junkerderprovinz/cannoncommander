// Strg+V with a picture or a text from another program: the clipboard's content becomes a file in the open folder,
// under a name it asks for. Names cut or copied in the panels go first, as Krusader's own clipboard, and in the
// desktop app files copied in Explorer or another file manager. It listens to the paste event rather than the key, as
// only the event carries what other programs put on the clipboard.
import { run } from '@/core/actions';
import { host } from '@/core/host';
import { toast } from '@/core/toast';
import { view } from '@/core/views';
import { winStack } from '@/core/windows';
import { t } from '@/i18n';
import { useClipboard } from '@/stores/clipboard';
import { usePanels } from '@/stores/panels';
import { houseName } from '@/ui/house/name';
import { made } from '@/ui/house/scenes';
import { freeName, namesIn } from '@/ui/tools';
import { addFiles } from '@/features/upload/queue';

const pad = (n: number) => String(n).padStart(2, '0');
const stamp = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}-${pad(d.getMinutes())}`;

const photo = (url: string) => `<img class="house-photo" src="${url}" alt="">`;

export function pasteWindow(folder: string, pic?: File, text?: string) {
  const ext = pic ? (pic.type.split('/')[1] || 'png').replace('jpeg', 'jpg') : 'txt';
  const url = pic ? URL.createObjectURL(pic) : '';
  houseName({
    head: t(pic ? 'pastefile.pictureHead' : 'pastefile.textHead'), sub: t('pastefile.sub', { path: folder }), stem: true,
    value: freeName(namesIn(folder), pic ? t('pastefile.shot', { stamp: stamp(), ext }) : t('pastefile.note')),
    verb: t('pastefile.create'), g: 'IconPaste', art: (taken) => (pic ? photo(url) : made('newfile', taken)), takenText: t('pastefile.taken'),
    taken: (name) => namesIn(folder).has(name),
    run: (name) => {
      void addFiles([pic ? new File([pic], name, { type: pic.type }) : new File([text!], name, { type: 'text/plain' })], folder);
      toast(t('pastefile.made', { name }));
    },
    closed: () => { if (url) URL.revokeObjectURL(url); },
  });
}

export default function setup() {
  const F = usePanels(), clip = useClipboard();
  document.addEventListener('paste', async (e) => {
    if (view.id !== 'files' || winStack.length || (e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable]')) return;
    const data = e.clipboardData;
    const pic = [...(data?.files || [])].find((f) => f.type.startsWith('image/'));
    const text = data?.getData('text/plain');
    const folder = F.T().path;
    if (clip.clip || host.desktop) {
      e.preventDefault();
      if (await run('pasteFiles')) return;
    }
    if (!pic && !text) { toast(t('pastefile.empty'), 'warn'); return; }
    e.preventDefault();
    if (folder.includes('::')) { toast(t('pastefile.archive'), 'warn'); return; }
    pasteWindow(folder, pic, text);
  });
}
