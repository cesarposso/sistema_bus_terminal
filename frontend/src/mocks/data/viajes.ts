import type { Viaje } from '@/types';

export const viajesMock: Viaje[] = [
  {
    idViaje: 1,
    idRuta: 10,
    idBus: 101,
    origen: 'Bogotá',
    destino: 'Medellín',
    fechaSalida: '2026-12-01T08:30:00Z',
    precio: 95000,
    estado: 'PROGRAMADO',
  },
  {
    idViaje: 2,
    idRuta: 11,
    idBus: 102,
    origen: 'Bogotá',
    destino: 'Cali',
    fechaSalida: '2026-12-01T14:00:00Z',
    precio: 110000,
    estado: 'PROGRAMADO',
  },
  {
    idViaje: 3,
    idRuta: 10,
    idBus: 103,
    origen: 'Bogotá',
    destino: 'Medellín',
    fechaSalida: '2026-12-01T21:45:00Z',
    precio: 105000,
    estado: 'PROGRAMADO',
  },
];
