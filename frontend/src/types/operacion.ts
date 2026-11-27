// TODO: completar/alinear campos con docs/mer_unificado.html y schema.d.ts.

export type ClaseServicio = 'Clásico' | 'Preferencial' | 'VIP Diamante';

export interface Ciudad {
  idCiudad: number;
  nombre: string;
  departamento: string;
}

export interface Ruta {
  idRuta: number;
  idCiudadOrigen: number;
  idCiudadDestino: number;
  duracionEstimadaMin: number;
  distanciaKm: number;
}

export interface Bus {
  idBus: number;
  placa: string;
  modelo: string;
  capacidad: number;
}

export interface Silla {
  idSilla: number;
  idBus: number;
  numero: string;
  piso: number;
  tipo: string;
}

export interface Viaje {
  idViaje: number;
  idRuta: number;
  idBus?: number;
  origen: string;
  destino: string;
  fechaSalida: string;
  precio: number;
  estado: string;
  claseServicio?: ClaseServicio;
  cuposDisponibles?: number;
  capacidadTotal?: number;
  duracionMin?: number;
  placaBus?: string;
  amenidades?: string[];
}
