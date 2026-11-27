// TODO: completar/alinear campos con docs/mer_unificado.html y schema.d.ts.

export interface SillaViaje {
  idSillaViaje: number;
  idViaje: number;
  idSilla: number;
  estado: string;
}

export interface Compra {
  idCompra: number;
  idUsuario: number;
  fechaCompra: string;
  total: number;
  estado: string;
}

export interface Pasajero {
  idPasajero: number;
  nombreCompleto: string;
  tipoDocumento: string;
  numeroDocumento: string;
}

export interface Tiquete {
  idTiquete: number;
  idCompra: number;
  idSillaViaje: number;
  idPasajero: number;
  codigoQr: string;
  estado: string;
}
