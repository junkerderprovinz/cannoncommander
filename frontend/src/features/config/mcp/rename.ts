// Umbenennen of an MCP key: the window waits for the server, and a name it refuses stays in the field with the reason.
import { ref } from 'vue';
import { ApiError } from '@/api/client';
import type { McpKey } from '@/api/mcp';
import { c } from '@/features/config/shared';
import { houseName } from '@/ui/house/name';
import { made } from '@/ui/house/scenes';

export function renameKey(k: McpKey, save: (label: string) => Promise<unknown>) {
  const refused = ref({ name: '', why: '' });
  const w = houseName({
    head: c('mcp.renameHead'), sub: c('mcp.renameSub'), value: k.label, old: k.label, verb: c('save'), g: 'IconCheck',
    art: (bad) => made('key', bad),
    taken: (name) => refused.value.name === name && refused.value.why,
    run: (name) => {
      if (name === k.label) return undefined;
      save(name).then(() => w.close(), (e) => { refused.value = { name, why: e instanceof ApiError ? e.message : c('notSaved') }; });
      return false;
    },
  });
}
