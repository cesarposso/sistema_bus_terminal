import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import {
  type ListarViajesAdminParams,
  type ViajeCrear,
  viajesApi,
} from '@/api';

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

export function useRutas() {
  return useQuery({
    queryKey: ['operacion', 'rutas'],
    queryFn: () => viajesApi.listarRutas(),
    staleTime: 5 * 60_000,
  });
}

export function useBuses() {
  return useQuery({
    queryKey: ['operacion', 'buses'],
    queryFn: () => viajesApi.listarBuses(),
    staleTime: 5 * 60_000,
  });
}

export function useConductores() {
  return useQuery({
    queryKey: ['operacion', 'conductores'],
    queryFn: () => viajesApi.listarConductores(),
    staleTime: 5 * 60_000,
  });
}

export function useBuscarViajes(params: UseBuscarViajesParams = {}) {
  const fecha = params.fecha?.trim() ?? '';

  return useQuery({
    queryKey: [
      'viajes',
      'buscar',
      params.idOrigen ?? null,
      params.idDestino ?? null,
      fecha || null,
    ],
    queryFn: () =>
      viajesApi.buscar({
        idOrigen: params.idOrigen,
        idDestino: params.idDestino,
        fecha: fecha || undefined,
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

function invalidateViajes(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: ['viajes', 'admin'] });
  void queryClient.invalidateQueries({ queryKey: ['viajes', 'buscar'] });
  void queryClient.invalidateQueries({ queryKey: ['viajes', 'detalle'] });
}

export function useCrearViaje() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: ViajeCrear) => viajesApi.crear(body),
    onSuccess: () => invalidateViajes(queryClient),
  });
}

export function useAsignarBus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ idViaje, idBus }: { idViaje: number; idBus: number }) =>
      viajesApi.asignarBus(idViaje, { idBus }),
    onSuccess: () => invalidateViajes(queryClient),
  });
}

export function useAsignarConductor() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      idViaje,
      idConductor,
    }: {
      idViaje: number;
      idConductor: number;
    }) => viajesApi.asignarConductor(idViaje, { idConductor }),
    onSuccess: () => invalidateViajes(queryClient),
  });
}

export type AccionEstadoViaje = 'iniciar' | 'finalizar' | 'cancelar';

export function useCambiarEstadoViaje() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      idViaje,
      accion,
    }: {
      idViaje: number;
      accion: AccionEstadoViaje;
    }) => {
      if (accion === 'iniciar') return viajesApi.iniciar(idViaje);
      if (accion === 'finalizar') return viajesApi.finalizar(idViaje);
      return viajesApi.cancelar(idViaje);
    },
    onSuccess: () => invalidateViajes(queryClient),
  });
}
