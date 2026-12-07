import type { Ciudad, EstadoViaje, Viaje } from '@/types';

import { apiClient, unwrapApiResponse } from './client';
import type { components } from './schema';

export type AsignarBus = components['schemas']['AsignarBus'];
export type AsignarConductor = components['schemas']['AsignarConductor'];
export type BusCrear = components['schemas']['BusCrear'];
export type BusRespuesta = components['schemas']['BusRespuesta'];
export type CategoriaLicencia = components['schemas']['CategoriaLicencia'];
export type CiudadCrear = components['schemas']['CiudadCrear'];
export type ConductorActualizar = components['schemas']['ConductorActualizar'];
export type ConductorCrear = components['schemas']['ConductorCrear'];
export type ConductorRespuesta = components['schemas']['ConductorRespuesta'];
export type EstadoBus = components['schemas']['EstadoBus'];
export type EstadoConductor = components['schemas']['EstadoConductor'];
export type RutaCrear = components['schemas']['RutaCrear'];
export type RutaModificar = components['schemas']['RutaModificar'];
export type RutaRespuesta = components['schemas']['RutaRespuesta'];
export type ViajeCrear = components['schemas']['ViajeCrear'];

export interface BuscarViajesParams {
  idOrigen?: number;
  idDestino?: number;
  fecha?: string;
}

export interface ListarViajesAdminParams {
  estado?: EstadoViaje;
  idRuta?: number;
}

export const viajesApi = {
  async buscar(params: BuscarViajesParams = {}): Promise<Viaje[]> {
    const query: BuscarViajesParams = {};
    if (Number.isInteger(params.idOrigen) && (params.idOrigen ?? 0) > 0) {
      query.idOrigen = params.idOrigen;
    }
    if (Number.isInteger(params.idDestino) && (params.idDestino ?? 0) > 0) {
      query.idDestino = params.idDestino;
    }
    const fecha = params.fecha?.trim();
    if (fecha) {
      query.fecha = fecha;
    }

    const res = await apiClient.GET('/api/v1/operacion/viajes/buscar', {
      params: { query },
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

  async crearCiudad(body: CiudadCrear): Promise<Ciudad> {
    const res = await apiClient.POST('/api/v1/operacion/ciudades', { body });
    return unwrapApiResponse(res, 'Error al registrar la ciudad');
  },

  async listarRutas(incluirInactivas = false): Promise<RutaRespuesta[]> {
    const res = await apiClient.GET('/api/v1/operacion/rutas', {
      params: incluirInactivas
        ? { query: { incluirInactivas: true } }
        : undefined,
    });
    return unwrapApiResponse(res, 'Error al consultar rutas');
  },

  async crearRuta(body: RutaCrear): Promise<RutaRespuesta> {
    const res = await apiClient.POST('/api/v1/operacion/rutas', { body });
    return unwrapApiResponse(res, 'Error al crear la ruta');
  },

  async modificarRuta(
    idRuta: number,
    body: RutaModificar,
  ): Promise<RutaRespuesta> {
    const res = await apiClient.PUT('/api/v1/operacion/rutas/{id_ruta}', {
      params: { path: { id_ruta: idRuta } },
      body,
    });
    return unwrapApiResponse(res, 'Error al modificar la ruta');
  },

  async desactivarRuta(idRuta: number): Promise<RutaRespuesta> {
    const res = await apiClient.POST('/api/v1/operacion/rutas/{id_ruta}/desactivar', {
      params: { path: { id_ruta: idRuta } },
    });
    return unwrapApiResponse(res, 'Error al desactivar la ruta');
  },

  async activarRuta(idRuta: number): Promise<RutaRespuesta> {
    const res = await apiClient.POST('/api/v1/operacion/rutas/{id_ruta}/activar', {
      params: { path: { id_ruta: idRuta } },
    });
    return unwrapApiResponse(res, 'Error al activar la ruta');
  },

  async listarBuses(): Promise<BusRespuesta[]> {
    const res = await apiClient.GET('/api/v1/operacion/buses');
    return unwrapApiResponse(res, 'Error al consultar buses');
  },

  async crearBus(body: BusCrear): Promise<BusRespuesta> {
    const res = await apiClient.POST('/api/v1/operacion/buses', { body });
    return unwrapApiResponse(res, 'Error al registrar el bus');
  },

  async cambiarEstadoBus(idBus: number, estado: EstadoBus): Promise<BusRespuesta> {
    const res = await apiClient.PATCH('/api/v1/operacion/buses/{id_bus}/estado', {
      params: { path: { id_bus: idBus } },
      body: { estado },
    });
    return unwrapApiResponse(res, 'Error al cambiar el estado del bus');
  },

  async listarConductores(): Promise<ConductorRespuesta[]> {
    const res = await apiClient.GET('/api/v1/operacion/conductores');
    return unwrapApiResponse(res, 'Error al consultar conductores');
  },

  async crearConductor(body: ConductorCrear): Promise<ConductorRespuesta> {
    const res = await apiClient.POST('/api/v1/operacion/conductores', { body });
    return unwrapApiResponse(res, 'Error al registrar el conductor');
  },

  async actualizarConductor(
    idConductor: number,
    body: ConductorActualizar,
  ): Promise<ConductorRespuesta> {
    const res = await apiClient.PATCH('/api/v1/operacion/conductores/{id_conductor}', {
      params: { path: { id_conductor: idConductor } },
      body,
    });
    return unwrapApiResponse(res, 'Error al actualizar el conductor');
  },

  async cambiarEstadoConductor(
    idConductor: number,
    estado: EstadoConductor,
  ): Promise<ConductorRespuesta> {
    const res = await apiClient.PATCH('/api/v1/operacion/conductores/{id_conductor}/estado', {
      params: { path: { id_conductor: idConductor } },
      body: { estado },
    });
    return unwrapApiResponse(res, 'Error al cambiar el estado del conductor');
  },

  async crear(body: ViajeCrear): Promise<Viaje> {
    const res = await apiClient.POST('/api/v1/operacion/viajes', { body });
    return unwrapApiResponse(res, 'Error al programar el viaje');
  },

  async asignarBus(idViaje: number, body: AsignarBus): Promise<Viaje> {
    const res = await apiClient.PUT('/api/v1/operacion/viajes/{id_viaje}/bus', {
      params: { path: { id_viaje: idViaje } },
      body,
    });
    return unwrapApiResponse(res, 'Error al asignar el bus');
  },

  async asignarConductor(
    idViaje: number,
    body: AsignarConductor,
  ): Promise<Viaje> {
    const res = await apiClient.PUT(
      '/api/v1/operacion/viajes/{id_viaje}/conductor',
      {
        params: { path: { id_viaje: idViaje } },
        body,
      },
    );
    return unwrapApiResponse(res, 'Error al asignar el conductor');
  },

  async iniciar(idViaje: number): Promise<Viaje> {
    const res = await apiClient.POST(
      '/api/v1/operacion/viajes/{id_viaje}/iniciar',
      { params: { path: { id_viaje: idViaje } } },
    );
    return unwrapApiResponse(res, 'Error al iniciar el viaje');
  },

  async finalizar(idViaje: number): Promise<Viaje> {
    const res = await apiClient.POST(
      '/api/v1/operacion/viajes/{id_viaje}/finalizar',
      { params: { path: { id_viaje: idViaje } } },
    );
    return unwrapApiResponse(res, 'Error al finalizar el viaje');
  },

  async cancelar(idViaje: number): Promise<Viaje> {
    const res = await apiClient.POST(
      '/api/v1/operacion/viajes/{id_viaje}/cancelar',
      { params: { path: { id_viaje: idViaje } } },
    );
    return unwrapApiResponse(res, 'Error al cancelar el viaje');
  },
};
