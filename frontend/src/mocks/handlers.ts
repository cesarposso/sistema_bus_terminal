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
  http.get('/api/v1/operacion/viajes/buscar', ({ request }) => {
    const url = new URL(request.url);
    const idOrigen = Number(url.searchParams.get('idOrigen'));
    const idDestino = Number(url.searchParams.get('idDestino'));
    const fecha = url.searchParams.get('fecha');

    const ciudadOrigen = Number.isInteger(idOrigen) && idOrigen > 0
      ? ciudadesMock.find((c) => c.idCiudad === idOrigen)?.nombre
      : undefined;
    const ciudadDestino = Number.isInteger(idDestino) && idDestino > 0
      ? ciudadesMock.find((c) => c.idCiudad === idDestino)?.nombre
      : undefined;

    const filtrados = viajesMock.filter((v) => {
      if (ciudadOrigen && v.origen !== ciudadOrigen) return false;
      if (ciudadDestino && v.destino !== ciudadDestino) return false;
      if (fecha && !v.fechaHoraSalida.startsWith(fecha)) return false;
      return true;
    });

    return HttpResponse.json(filtrados);
  }),
  http.get('/api/v1/operacion/viajes/:idViaje', ({ params }) => {
    const idViaje = Number(params.idViaje);
    const viaje = viajesMock.find((v) => v.idViaje === idViaje);
    if (!viaje) {
      return HttpResponse.json(
        { detail: 'Viaje no encontrado' },
        { status: 404 },
      );
    }
    return HttpResponse.json(viaje);
  }),
  http.get('/api/v1/operacion/viajes', () => {
    return HttpResponse.json(viajesMock);
  }),
  http.post('/api/v1/auth/restablecer', async ({ request }) => {
    const body = (await request.json().catch(() => null)) as {
      token?: string;
      nuevaContrasena?: string;
    } | null;

    const token = body?.token ?? '';
    const pwd = body?.nuevaContrasena ?? '';

    if (
      token.length < 20 ||
      pwd.length < 8 ||
      !pwd.trim() ||
      !/[A-Za-z]/.test(pwd) ||
      !/[0-9]/.test(pwd)
    ) {
      return HttpResponse.json(
        { detail: 'Token inválido o expirado' },
        { status: 400 },
      );
    }

    return HttpResponse.json({ mensaje: 'Contraseña actualizada' });
  }),
];
