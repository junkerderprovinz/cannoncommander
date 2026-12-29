import { tools } from '@/api/tools';
import { orElevated } from '@/features/elevate/ask';
import { objects } from '@/features/jobs/label';

// renameAll renames entries in one go. names are the ones that change, which a question or a message calls by the only
// name or by their number.
export function renameAll(names: string[], req: Parameters<typeof tools.renameBatch>[0]) {
  const what = names.length === 1 ? names[0]! : objects(names.length);
  return orElevated('rename', what, what, (elevate) => tools.renameBatch({ ...req, elevate }));
}
