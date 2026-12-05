import { apiClient, unwrapApiResponse } from './client';
import type { components } from './schema';

export type MetodoPagoApi = components['schemas']['MetodoPago'];
export type PagoCrear = components['schemas']['PagoCrear'];
export type PagoRespuesta = components['schemas']['PagoRespuesta'];

export const pagosApi = {
  async procesar(body: PagoCrear): Promise<PagoRespuesta> {
    const res = await apiClient.POST('/api/v1/pagos', { body });
    return unwrapApiResponse(res, 'Error al procesar el pago');
  },

  async listarPorCompra(idCompra: number): Promise<PagoRespuesta[]> {
    const res = await apiClient.GET('/api/v1/pagos', {
      params: { query: { idCompra } },
    });
    return unwrapApiResponse(res, 'Error al consultar los pagos de la compra');
  },
};
