import type { Ciudad, EstadoViaje, Viaje } from '@/types';

import { API_BASE_URL, apiClient } from './client';

export interface BuscarViajesParams {
  idOrigen: number;
  idDestino: number;
  fecha: string;
}

export interface ListarViajesAdminParams {
  estado?: EstadoViaje;
  idRuta?: number;
}

function getErrorDetail(error: unknown): string | null {
  if (typeof error === 'object' && error !== null && 'detail' in error) {
    const detail = (error as { detail?: unknown }).detail;
    if (typeof detail === 'string') return detail;
  }
  return null;
}

function unwrap<T>(
  result: { data?: T; error?: unknown; response: Response },
  context: string,
): T {
  if (result.error !== undefined || result.data === undefined) {
    const detail = getErrorDetail(result.error);
    throw new Error(
      detail ?? `${context} (${result.response.status})`,
    );
  }
  return result.data;
}

export const viajesApi = {
  async buscar(params: BuscarViajesParams): Promise<Viaje[]> {
    const res = await apiClient.GET('/api/v1/operacion/viajes/buscar', {
      params: { query: params },
    });
    return unwrap(res, 'Error al buscar viajes');
  },

  // shortcut: backend /viajes/buscar requires idOrigen+idDestino+fecha, drop when backend allows optional filters
  async buscarDemoCatalogo(): Promise<Viaje[]> {
    const response = await fetch(`${API_BASE_URL}/api/v1/operacion/viajes/buscar`);
    if (!response.ok) {
      throw new Error(`Error al consultar viajes (${response.status})`);
    }
    return (await response.json()) as Viaje[];
  },

  async obtener(idViaje: number): Promise<Viaje> {
    const res = await apiClient.GET('/api/v1/operacion/viajes/{id_viaje}', {
      params: { path: { id_viaje: idViaje } },
    });
    return unwrap(res, 'Error al consultar el viaje');
  },

  async listarAdmin(params?: ListarViajesAdminParams): Promise<Viaje[]> {
    const res = await apiClient.GET('/api/v1/operacion/viajes', {
      params: { query: params },
    });
    return unwrap(res, 'Error al consultar el panel de viajes');
  },

  async listarCiudades(): Promise<Ciudad[]> {
    const res = await apiClient.GET('/api/v1/operacion/ciudades');
    return unwrap(res, 'Error al consultar ciudades');
  },
};
