import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import {
  type BusCrear,
  type CiudadCrear,
  type ConductorActualizar,
  type ConductorCrear,
  type ConductorRespuesta,
  type EstadoBus,
  type EstadoConductor,
  type ListarViajesAdminParams,
  type RutaCrear,
  type RutaModificar,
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

export function useCrearCiudad() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: CiudadCrear) => viajesApi.crearCiudad(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['ciudades'] });
    },
  });
}

export function useRutas(incluirInactivas = false) {
  return useQuery({
    queryKey: ['operacion', 'rutas', incluirInactivas],
    queryFn: () => viajesApi.listarRutas(incluirInactivas),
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

export function useCrearRuta() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: RutaCrear) => viajesApi.crearRuta(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['operacion', 'rutas'] });
    },
  });
}

export function useModificarRuta() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ idRuta, body }: { idRuta: number; body: RutaModificar }) =>
      viajesApi.modificarRuta(idRuta, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['operacion', 'rutas'] });
      invalidateViajes(queryClient);
    },
  });
}

export function useDesactivarRuta() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (idRuta: number) => viajesApi.desactivarRuta(idRuta),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['operacion', 'rutas'] });
      invalidateViajes(queryClient);
    },
  });
}

export function useActivarRuta() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (idRuta: number) => viajesApi.activarRuta(idRuta),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['operacion', 'rutas'] });
      invalidateViajes(queryClient);
    },
  });
}

export function useCrearBus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: BusCrear) => viajesApi.crearBus(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['operacion', 'buses'] });
    },
  });
}

export function useCambiarEstadoBus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ idBus, estado }: { idBus: number; estado: EstadoBus }) =>
      viajesApi.cambiarEstadoBus(idBus, estado),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['operacion', 'buses'] });
      invalidateViajes(queryClient);
    },
  });
}

export function useCrearConductor() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: ConductorCrear) => viajesApi.crearConductor(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['operacion', 'conductores'],
      });
    },
  });
}

export function useActualizarConductor() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      idConductor,
      body,
    }: {
      idConductor: number;
      body: ConductorActualizar;
    }) => viajesApi.actualizarConductor(idConductor, body),
    onSuccess: (updated) => {
      queryClient.setQueryData<ConductorRespuesta[]>(
        ['operacion', 'conductores'],
        (prev) =>
          prev?.map((c) =>
            c.idConductor === updated.idConductor ? updated : c,
          ),
      );
      void queryClient.invalidateQueries({
        queryKey: ['operacion', 'conductores'],
      });
      invalidateViajes(queryClient);
    },
  });
}

export function useCambiarEstadoConductor() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      idConductor,
      estado,
    }: {
      idConductor: number;
      estado: EstadoConductor;
    }) => viajesApi.cambiarEstadoConductor(idConductor, estado),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['operacion', 'conductores'],
      });
      invalidateViajes(queryClient);
    },
  });
}
