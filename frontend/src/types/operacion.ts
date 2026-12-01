import type { components } from '@/api/schema';

export type ClaseServicio = 'Clásico' | 'Preferencial' | 'VIP Diamante';

export type Ciudad = components['schemas']['CiudadRespuesta'];
export type Ruta = components['schemas']['RutaRespuesta'];
export type Bus = components['schemas']['BusRespuesta'];
export type Silla = components['schemas']['SillaRespuesta'];
export type EstadoViaje = components['schemas']['EstadoViaje'];
export type UbicacionSilla = components['schemas']['UbicacionSilla'];

// Campos opcionales de UI mientras el endpoint de viajes incorpora metadatos de flota/cupos.
export type Viaje = components['schemas']['ViajeRespuesta'] & {
  claseServicio?: ClaseServicio;
  cuposDisponibles?: number;
  capacidadTotal?: number;
  duracionMin?: number;
  placaBus?: string;
  amenidades?: string[];
};
