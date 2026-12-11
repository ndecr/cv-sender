import { JobsContext } from '../context';
import { createContextHook } from './createContextHook';

export const useJobs = createContextHook(JobsContext, 'useJobs', 'JobsProvider');
