import type { Ciudad, Ruta } from '@/types';

import { ciudadesMock } from './ciudades';

function findCiudad(id: number): Ciudad {
  return ciudadesMock.find((c) => c.idCiudad === id) ?? ciudadesMock[0];
}

export const rutasMock: Ruta[] = [
  {
    idRuta: 10,
    idCiudadOrigen: 1,
    idCiudadDestino: 2,
    ciudadOrigen: findCiudad(1),
    ciudadDestino: findCiudad(2),
    duracionEstimadaMin: 540,
    distanciaKm: 415,
    precioBase: 98000,
    activa: true,
  },
  {
    idRuta: 11,
    idCiudadOrigen: 1,
    idCiudadDestino: 3,
    ciudadOrigen: findCiudad(1),
    ciudadDestino: findCiudad(3),
    duracionEstimadaMin: 600,
    distanciaKm: 460,
    precioBase: 112000,
    activa: true,
  },
  {
    idRuta: 12,
    idCiudadOrigen: 4,
    idCiudadDestino: 5,
    ciudadOrigen: findCiudad(4),
    ciudadDestino: findCiudad(5),
    duracionEstimadaMin: 135,
    distanciaKm: 120,
    precioBase: 38000,
    activa: true,
  },
  {
    idRuta: 13,
    idCiudadOrigen: 6,
    idCiudadDestino: 1,
    ciudadOrigen: findCiudad(6),
    ciudadDestino: findCiudad(1),
    duracionEstimadaMin: 480,
    distanciaKm: 398,
    precioBase: 92000,
    activa: true,
  },
  {
    idRuta: 14,
    idCiudadOrigen: 7,
    idCiudadDestino: 2,
    ciudadOrigen: findCiudad(7),
    ciudadDestino: findCiudad(2),
    duracionEstimadaMin: 510,
    distanciaKm: 405,
    precioBase: 108000,
    activa: true,
  },
  {
    idRuta: 15,
    idCiudadOrigen: 8,
    idCiudadDestino: 4,
    ciudadOrigen: findCiudad(8),
    ciudadDestino: findCiudad(4),
    duracionEstimadaMin: 270,
    distanciaKm: 295,
    precioBase: 68000,
    activa: true,
  },
];
