import { describe, expect, it, vi } from 'vitest';
import { rowAction, rowMenu } from './kit';

describe('a list row', () => {
  it('keeps one action in view that runs what it names', () => {
    const run = vi.fn();
    const action = rowAction(['Bearbeiten', 'IconPencil', run]);
    expect([action.label, action.labelKey]).toEqual(['Bearbeiten', 'IconPencil']);
    action.onClick();
    expect(run).toHaveBeenCalledOnce();
  });

  it('puts the rest behind its More button and leaves out what does not apply', () => {
    const menu = rowMenu(false, ['Entfernen', 'IconTrash', () => {}], undefined);
    expect(menu?.label).toBe('Weitere Aktionen');
    expect(menu?.items.map((i) => (typeof i === 'object' && 'label' in i ? i.label : i))).toEqual(['Entfernen']);
  });

  it('gets no More button when nothing is left for it', () => {
    expect(rowMenu(false, undefined)).toBeUndefined();
  });
});
