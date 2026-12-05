import { useQuery } from '@tanstack/react-query';

import { ventasApi } from '@/api';

export function useMisCompras() {
  return useQuery({
    queryKey: ['ventas', 'compras', 'mias'],
    queryFn: () => ventasApi.misCompras(),
  });
}

export function useMapaSillas(idViaje: number | null) {
  return useQuery({
    queryKey: ['ventas', 'sillas', idViaje],
    queryFn: () => ventasApi.mapaSillas(idViaje!),
    enabled: idViaje !== null && idViaje > 0,
  });
}
