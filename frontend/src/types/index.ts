export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export type { Bus, Ciudad, Ruta, Silla, Viaje } from './operacion';
export type { Compra, Pasajero, SillaViaje, Tiquete } from './ventas';
export type { Pago } from './pagos';
