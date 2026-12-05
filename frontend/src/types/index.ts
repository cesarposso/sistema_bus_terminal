export type {
  Bus,
  Ciudad,
  ClaseServicio,
  EstadoViaje,
  Ruta,
  Silla,
  UbicacionSilla,
  Viaje,
} from './operacion';
export type { Compra, Pasajero, SillaViaje, Tiquete } from './ventas';
export type {
  EstadoPago,
  MetodoPagoApi,
  Pago,
  PagoCrear,
  Reembolso,
} from './pagos';

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
