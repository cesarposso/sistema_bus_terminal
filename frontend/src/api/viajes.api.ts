import type { Ciudad, EstadoViaje, Viaje } from '@/types';

import { apiClient, unwrapApiResponse } from './client';

export interface BuscarViajesParams {
  idOrigen: number;
  idDestino: number;
  fecha: string;
}

export interface ListarViajesAdminParams {
  estado?: EstadoViaje;
  idRuta?: number;
}

export const viajesApi = {
  async buscar(params: BuscarViajesParams): Promise<Viaje[]> {
    const fecha = params.fecha.trim();
    if (
      !Number.isInteger(params.idOrigen) ||
      params.idOrigen <= 0 ||
      !Number.isInteger(params.idDestino) ||
      params.idDestino <= 0 ||
      !fecha
    ) {
      throw new Error(
        'Debes indicar idOrigen, idDestino y fecha para buscar viajes.',
      );
    }

    const res = await apiClient.GET('/api/v1/operacion/viajes/buscar', {
      params: {
        query: {
          idOrigen: params.idOrigen,
          idDestino: params.idDestino,
          fecha,
        },
      },
    });
    return unwrapApiResponse(res, 'Error al buscar viajes');
  },

  async obtener(idViaje: number): Promise<Viaje> {
    const res = await apiClient.GET('/api/v1/operacion/viajes/{id_viaje}', {
      params: { path: { id_viaje: idViaje } },
    });
    return unwrapApiResponse(res, 'Error al consultar el viaje');
  },

  async listarAdmin(params?: ListarViajesAdminParams): Promise<Viaje[]> {
    const res = await apiClient.GET('/api/v1/operacion/viajes', {
      params: { query: params },
    });
    return unwrapApiResponse(res, 'Error al consultar el panel de viajes');
  },

  async listarCiudades(): Promise<Ciudad[]> {
    const res = await apiClient.GET('/api/v1/operacion/ciudades');
    return unwrapApiResponse(res, 'Error al consultar ciudades');
  },
};
