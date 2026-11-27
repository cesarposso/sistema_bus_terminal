import { http, HttpResponse } from 'msw';

import { ciudadesMock } from './data/ciudades';
import { rutasMock } from './data/rutas';
import { viajesMock } from './data/viajes';

export const handlers = [
  http.get('/api/v1/operacion/ciudades', () => {
    return HttpResponse.json(ciudadesMock);
  }),
  http.get('/api/v1/operacion/rutas', () => {
    return HttpResponse.json(rutasMock);
  }),
  http.get('/api/v1/operacion/viajes', () => {
    return HttpResponse.json(viajesMock);
  }),
];
