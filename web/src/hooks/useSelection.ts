import { SelectionContext } from '../context';
import { createContextHook } from './createContextHook';

export const useSelection = createContextHook(
  SelectionContext,
  'useSelection',
  'SelectionProvider'
);
