import { useQuery } from '@tanstack/react-query';

import { type ListarViajesAdminParams, viajesApi } from '@/api';

export interface UseBuscarViajesParams {
  idOrigen?: number;
  idDestino?: number;
  fecha?: string;
}

export function useCiudades() {
  return useQuery({
    queryKey: ['ciudades'],
    queryFn: () => viajesApi.listarCiudades(),
    staleTime: 5 * 60_000,
  });
}

export function useBuscarViajes(params: UseBuscarViajesParams) {
  const fecha = params.fecha?.trim() ?? '';
  const listo = Boolean(params.idOrigen && params.idDestino && fecha);

  return useQuery({
    queryKey: [
      'viajes',
      'buscar',
      params.idOrigen ?? null,
      params.idDestino ?? null,
      fecha || null,
    ],
    enabled: listo,
    queryFn: () =>
      viajesApi.buscar({
        idOrigen: params.idOrigen!,
        idDestino: params.idDestino!,
        fecha,
      }),
  });
}

export function useViaje(idViaje: number | null) {
  const valid =
    idViaje !== null && Number.isInteger(idViaje) && idViaje > 0;

  return useQuery({
    queryKey: ['viajes', 'detalle', idViaje],
    enabled: valid,
    queryFn: () => viajesApi.obtener(idViaje!),
  });
}

export function useViajesAdmin(params?: ListarViajesAdminParams) {
  return useQuery({
    queryKey: ['viajes', 'admin', params ?? {}],
    queryFn: () => viajesApi.listarAdmin(params),
  });
}
