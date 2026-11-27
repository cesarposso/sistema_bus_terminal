import { useQuery } from '@tanstack/react-query';

import { viajesApi } from '@/api';

export function useViajes() {
  return useQuery({
    queryKey: ['viajes'],
    queryFn: () => viajesApi.listar(),
  });
}
