// TODO: completar/alinear campos con docs/mer_unificado.html y schema.d.ts.

export interface Pago {
  idPago: number;
  idCompra: number;
  idMetodoPago: number;
  monto: number;
  fechaPago: string;
  estado: string;
}
