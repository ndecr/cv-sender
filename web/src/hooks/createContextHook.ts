import { useContext, type Context } from 'react';

export function createContextHook<T>(
  ContextObject: Context<T | undefined>,
  hookName: string,
  providerName: string
): () => T {
  return function useContextHook(): T {
    const context = useContext(ContextObject);
    if (context === undefined) {
      throw new Error(`${hookName} must be used within a ${providerName}`);
    }
    return context;
  };
}
