import { apiClient, unwrapApiResponse } from './client';
import type { components } from './schema';

export type CompraRespuesta = components['schemas']['CompraRespuesta'];
export type TiqueteRespuesta = components['schemas']['TiqueteRespuesta'];
export type SillaViajeRespuesta = components['schemas']['SillaViajeRespuesta'];

export const ventasApi = {
  async misCompras(): Promise<CompraRespuesta[]> {
    const res = await apiClient.GET('/api/v1/ventas/compras/mias');
    return unwrapApiResponse(res, 'Error al consultar tus compras');
  },

  async mapaSillas(idViaje: number): Promise<SillaViajeRespuesta[]> {
    const res = await apiClient.GET('/api/v1/ventas/viajes/{id_viaje}/sillas', {
      params: { path: { id_viaje: idViaje } },
    });
    return unwrapApiResponse(res, 'Error al consultar el mapa de sillas');
  },
};
