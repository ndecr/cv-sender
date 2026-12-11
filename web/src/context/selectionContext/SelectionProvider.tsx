import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { SelectionContext, type SelectionContextValue } from './SelectionContext';

export function SelectionProvider({ children }: { children: ReactNode }) {
  const [selectedSirens, setSelectedSirens] = useState<Set<string>>(() => new Set());

  const toggleSelect = useCallback((siren: string) => {
    setSelectedSirens((prev) => {
      const next = new Set(prev);
      if (next.has(siren)) next.delete(siren);
      else next.add(siren);
      return next;
    });
  }, []);

  const selectMany = useCallback((sirens: string[], checked: boolean) => {
    setSelectedSirens((prev) => {
      const next = new Set(prev);
      for (const siren of sirens) {
        if (checked) next.add(siren);
        else next.delete(siren);
      }
      return next;
    });
  }, []);

  const replaceSelection = useCallback((sirens: string[]) => {
    setSelectedSirens(new Set(sirens));
  }, []);

  const removeFromSelection = useCallback((sirens: string[]) => {
    setSelectedSirens((prev) => {
      const next = new Set(prev);
      for (const siren of sirens) next.delete(siren);
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedSirens(new Set());
  }, []);

  const value = useMemo<SelectionContextValue>(
    () => ({
      selectedSirens,
      toggleSelect,
      selectMany,
      replaceSelection,
      removeFromSelection,
      clearSelection,
    }),
    [selectedSirens, toggleSelect, selectMany, replaceSelection, removeFromSelection, clearSelection]
  );

  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}
