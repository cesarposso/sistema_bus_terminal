import { QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useEffect } from 'react';

import { queryClient } from '@/lib/queryClient';
import { useAuthStore } from '@/store/auth.store';

export function Providers({ children }: { children: ReactNode }) {
  useEffect(() => {
    void useAuthStore.getState().hydrate();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
