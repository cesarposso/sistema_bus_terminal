import { apiClient, unwrapApiResponse } from './client';
import type { components } from './schema';

export type CompraCrear = components['schemas']['CompraCrear'];
export type CompraRespuesta = components['schemas']['CompraRespuesta'];
export type PasajeroDeTiquete = components['schemas']['PasajeroDeTiquete'];
export type PasajerosAsignar = components['schemas']['PasajerosAsignar'];
export type SillaViajeRespuesta = components['schemas']['SillaViajeRespuesta'];
export type TiqueteRespuesta = components['schemas']['TiqueteRespuesta'];

export const ventasApi = {
  async misCompras(): Promise<CompraRespuesta[]> {
    const res = await apiClient.GET('/api/v1/ventas/compras/mias');
    return unwrapApiResponse(res, 'Error al consultar tus compras');
  },

  async obtenerCompra(idCompra: number): Promise<CompraRespuesta> {
    const res = await apiClient.GET('/api/v1/ventas/compras/{id_compra}', {
      params: { path: { id_compra: idCompra } },
    });
    return unwrapApiResponse(res, 'Error al consultar la compra');
  },

  async mapaSillas(idViaje: number): Promise<SillaViajeRespuesta[]> {
    const res = await apiClient.GET('/api/v1/ventas/viajes/{id_viaje}/sillas', {
      params: { path: { id_viaje: idViaje } },
    });
    return unwrapApiResponse(res, 'Error al consultar el mapa de sillas');
  },

  async crearReserva(body: CompraCrear): Promise<CompraRespuesta> {
    const res = await apiClient.POST('/api/v1/ventas/compras', { body });
    return unwrapApiResponse(res, 'Error al reservar las sillas');
  },

  async asignarPasajeros(
    idCompra: number,
    body: PasajerosAsignar,
  ): Promise<CompraRespuesta> {
    const res = await apiClient.PUT(
      '/api/v1/ventas/compras/{id_compra}/pasajeros',
      {
        params: { path: { id_compra: idCompra } },
        body,
      },
    );
    return unwrapApiResponse(res, 'Error al asignar los datos de pasajeros');
  },
};
