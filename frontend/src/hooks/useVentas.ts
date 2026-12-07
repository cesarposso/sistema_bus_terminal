import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  ApiError,
  type CompraCrear,
  type PasajerosAsignar,
  ventasApi,
} from '@/api';

export function useMisCompras() {
  return useQuery({
    queryKey: ['ventas', 'compras', 'mias'],
    queryFn: () => ventasApi.misCompras(),
  });
}

export function useCompra(idCompra: number | null) {
  return useQuery({
    queryKey: ['ventas', 'compra', idCompra],
    queryFn: () => ventasApi.obtenerCompra(idCompra!),
    enabled: idCompra !== null && idCompra > 0,
  });
}

export function useMapaSillas(idViaje: number | null) {
  return useQuery({
    queryKey: ['ventas', 'sillas', idViaje],
    queryFn: () => ventasApi.mapaSillas(idViaje!),
    enabled: idViaje !== null && idViaje > 0,
  });
}

export function useCrearReserva() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: CompraCrear) => ventasApi.crearReserva(body),
    onSuccess: (compra, body) => {
      queryClient.setQueryData(['ventas', 'compra', compra.idCompra], compra);
      void queryClient.invalidateQueries({
        queryKey: ['ventas', 'compras', 'mias'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['ventas', 'sillas', body.idViaje],
      });
    },
    onError: (error, body) => {
      if (error instanceof ApiError && error.status === 409) {
        void queryClient.invalidateQueries({
          queryKey: ['ventas', 'sillas', body.idViaje],
        });
      }
    },
  });
}

export function useAsignarPasajeros() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      idCompra,
      body,
    }: {
      idCompra: number;
      body: PasajerosAsignar;
    }) => ventasApi.asignarPasajeros(idCompra, body),
    onSuccess: (compra) => {
      queryClient.setQueryData(['ventas', 'compra', compra.idCompra], compra);
      void queryClient.invalidateQueries({
        queryKey: ['ventas', 'compras', 'mias'],
      });
    },
  });
}

export function useSimulacionCancelacion(idTiquete: number | null) {
  return useQuery({
    queryKey: ['ventas', 'cancelacion', 'simular', idTiquete],
    queryFn: () => ventasApi.simularCancelacion(idTiquete!),
    enabled: idTiquete !== null && idTiquete > 0,
    retry: false,
  });
}

export function useCancelarTiquete() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (idTiquete: number) => ventasApi.cancelarTiquete(idTiquete),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['ventas', 'compras', 'mias'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['ventas', 'sillas'],
      });
    },
  });
}

export function useVentasViaje(idViaje: number | null) {
  return useQuery({
    queryKey: ['ventas', 'viaje', idViaje],
    queryFn: () => ventasApi.ventasDeViaje(idViaje!),
    enabled: idViaje !== null && idViaje > 0,
  });
}
