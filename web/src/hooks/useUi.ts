import { UiContext } from '../context';
import { createContextHook } from './createContextHook';

export const useUi = createContextHook(UiContext, 'useUi', 'UiProvider');
