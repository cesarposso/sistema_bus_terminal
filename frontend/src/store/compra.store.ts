import { create } from 'zustand';

// TODO: estado global del flujo de compra (viaje, sillas seleccionadas, pasajeros).
interface CompraState {
  idViajeSeleccionado: number | null;
}

export const useCompraStore = create<CompraState>(() => ({
  idViajeSeleccionado: null,
}));
