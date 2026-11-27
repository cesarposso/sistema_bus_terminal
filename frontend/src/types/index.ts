export type { Bus, Ciudad, ClaseServicio, Ruta, Silla, Viaje } from './operacion';
export type { Compra, Pasajero, SillaViaje, Tiquete } from './ventas';
export type { Pago } from './pagos';

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
