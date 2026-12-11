import { ConfigContext } from '../context';
import { createContextHook } from './createContextHook';

export const useConfig = createContextHook(ConfigContext, 'useConfig', 'ConfigProvider');
