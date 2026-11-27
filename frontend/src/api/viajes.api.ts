import { viajesMock } from '@/mocks/data/viajes';
import type { Viaje } from '@/types';

import { API_BASE_URL } from './client';

export interface ViajesApi {
  listar(): Promise<Viaje[]>;
}

export const httpViajesApi: ViajesApi = {
  async listar(): Promise<Viaje[]> {
    // TODO: migrar a apiClient.GET('/api/v1/operacion/viajes') al regenerar schema.d.ts con npm run gen:api.
    const response = await fetch(`${API_BASE_URL}/operacion/viajes`);
    if (!response.ok) {
      throw new Error(`Error al consultar viajes (${response.status})`);
    }
    return (await response.json()) as Viaje[];
  },
};

export const mockViajesApi: ViajesApi = {
  async listar(): Promise<Viaje[]> {
    return viajesMock;
  },
};
