import { useAuthStore } from './presentation/auth-store';

// Imperative public access for service adapters; shares the existing session store.
export const authenticationSessionState = {
  getState: () => useAuthStore.getState(),
  subscribe: (listener: Parameters<typeof useAuthStore.subscribe>[0]) =>
    useAuthStore.subscribe(listener),
};
