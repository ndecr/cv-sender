import { createContext } from 'react';

export interface SelectionContextValue {
  selectedSirens: Set<string>;
  toggleSelect: (siren: string) => void;
  selectMany: (sirens: string[], checked: boolean) => void;
  replaceSelection: (sirens: string[]) => void;
  removeFromSelection: (sirens: string[]) => void;
  clearSelection: () => void;
}

export const SelectionContext = createContext<SelectionContextValue | undefined>(undefined);
