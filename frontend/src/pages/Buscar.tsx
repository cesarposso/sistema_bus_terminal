import { type FormEvent, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Clock,
  Filter,
  MapPin,
  Search,
  Users,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';

import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import { useViajes } from '@/hooks/useViajes';
import { formatDuration, formatTimeShort, getLocalDateIso } from '@/lib/date';
import { cn } from '@/lib/utils';
import { ciudadesMock } from '@/mocks/data/ciudades';
import type { ClaseServicio, Viaje } from '@/types';

type FranjaHoraria = 'todos' | 'manana' | 'tarde' | 'noche';
type OrdenViaje = 'precio-asc' | 'precio-desc' | 'salida-asc';

const FRANJAS: { id: FranjaHoraria; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'manana', label: 'Mañana (05–11h)' },
  { id: 'tarde', label: 'Tarde (12–17h)' },
  { id: 'noche', label: 'Noche (18–23h)' },
];

const CLASES: ('Todas' | ClaseServicio)[] = [
  'Todas',
  'Clásico',
  'Preferencial',
  'VIP Diamante',
];

function matchesFranja(isoDate: string, franja: FranjaHoraria): boolean {
  if (franja === 'todos') return true;
  const hour = new Date(isoDate).getHours();
  if (franja === 'manana') return hour >= 5 && hour < 12;
  if (franja === 'tarde') return hour >= 12 && hour < 18;
  return hour >= 18 || hour < 5;
}

function getArrivalTimeShort(isoDate: string, durationMin?: number): string {
  if (!durationMin) return '--:--';
  const start = new Date(isoDate).getTime();
  if (Number.isNaN(start)) return '--:--';
  return formatTimeShort(new Date(start + durationMin * 60_000).toISOString());
}

export function Buscar() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: viajes = [], isLoading, isError } = useViajes();

  const hoyIso = getLocalDateIso(0);
  const mananaIso = getLocalDateIso(1);

  const initialOrigen = searchParams.get('origen') ?? '';
  const initialDestino = searchParams.get('destino') ?? '';
  const initialFecha = searchParams.get('fecha') ?? '';
  const initialPasajeros = Math.min(
    6,
    Math.max(1, Number(searchParams.get('pasajeros')) || 1),
  );
  const initialClase = (searchParams.get('clase') ?? 'Todas') as
    | 'Todas'
    | ClaseServicio;

  const [origen, setOrigen] = useState(initialOrigen);
  const [destino, setDestino] = useState(initialDestino);
  const [fecha, setFecha] = useState(initialFecha);
  const [pasajeros, setPasajeros] = useState(initialPasajeros);
  const [franja, setFranja] = useState<FranjaHoraria>('todos');
  const [clase, setClase] = useState<'Todas' | ClaseServicio>(
    CLASES.includes(initialClase) ? initialClase : 'Todas',
  );
  const [orden, setOrden] = useState<OrdenViaje>('salida-asc');

  const syncQuery = (next: {
    origen?: string;
    destino?: string;
    fecha?: string;
    pasajeros?: number;
    clase?: 'Todas' | ClaseServicio;
  }) => {
    const params = new URLSearchParams();
    const o = (next.origen ?? origen).trim();
    const d = (next.destino ?? destino).trim();
    const f = next.fecha ?? fecha;
    const p = next.pasajeros ?? pasajeros;
    const c = next.clase ?? clase;

    if (o) params.set('origen', o);
    if (d) params.set('destino', d);
    if (f) params.set('fecha', f);
    if (p > 1) params.set('pasajeros', String(p));
    if (c !== 'Todas') params.set('clase', c);
    setSearchParams(params, { replace: true });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    syncQuery({});
  };

  const handleSwap = () => {
    setOrigen(destino);
    setDestino(origen);
    syncQuery({ origen: destino, destino: origen });
  };

  const handleClearFilters = () => {
    setOrigen('');
    setDestino('');
    setFecha('');
    setPasajeros(1);
    setFranja('todos');
    setClase('Todas');
    setOrden('salida-asc');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const viajesFiltrados = useMemo<Viaje[]>(() => {
    const qOrigen = origen.trim().toLowerCase();
    const qDestino = destino.trim().toLowerCase();

    const filtered = viajes.filter((viaje) => {
      if (qOrigen && !viaje.origen.toLowerCase().includes(qOrigen)) {
        return false;
      }
      if (qDestino && !viaje.destino.toLowerCase().includes(qDestino)) {
        return false;
      }
      if (fecha && !viaje.fechaSalida.startsWith(fecha)) {
        return false;
      }
      if (!matchesFranja(viaje.fechaSalida, franja)) {
        return false;
      }
      if (clase !== 'Todas' && viaje.claseServicio !== clase) {
        return false;
      }
      if (
        viaje.cuposDisponibles !== undefined &&
        viaje.cuposDisponibles < pasajeros
      ) {
        return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (orden === 'precio-asc') return a.precio - b.precio;
      if (orden === 'precio-desc') return b.precio - a.precio;
      return (
        new Date(a.fechaSalida).getTime() - new Date(b.fechaSalida).getTime()
      );
    });
  }, [clase, destino, fecha, franja, orden, origen, pasajeros, viajes]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-3xl font-bold tracking-tight">
          Horarios y rutas disponibles
        </h1>
        <p className="text-sm text-muted-foreground">
          Compara horarios, clase de servicio y sillas disponibles antes de
          reservar.
        </p>
      </div>

      {/* Barra Bento de búsqueda */}
      <BentoCard className="p-5 sm:p-6">
        <datalist id="ciudades-buscar">
          {ciudadesMock.map((ciudad) => (
            <option key={ciudad.idCiudad} value={ciudad.nombre} />
          ))}
        </datalist>

        <form
          onSubmit={handleSubmit}
          className="grid items-end gap-3 lg:grid-cols-[1fr_auto_1fr_1.15fr_auto_auto]"
        >
          <label className="block space-y-1 text-xs font-medium text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              Origen
            </span>
            <input
              list="ciudades-buscar"
              type="text"
              value={origen}
              onChange={(e) => setOrigen(e.target.value)}
              placeholder="Cualquier ciudad"
              className="h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>

          <button
            type="button"
            onClick={handleSwap}
            aria-label="Intercambiar origen y destino"
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-border bg-background/60 text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-muted active:scale-[0.97]"
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          </button>

          <label className="block space-y-1 text-xs font-medium text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              Destino
            </span>
            <input
              list="ciudades-buscar"
              type="text"
              value={destino}
              onChange={(e) => setDestino(e.target.value)}
              placeholder="Cualquier ciudad"
              className="h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
              <span>Fecha</span>
              <span className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setFecha(hoyIso);
                    syncQuery({ fecha: hoyIso });
                  }}
                  className={cn(
                    'cursor-pointer rounded-full px-2 py-0.5 text-[11px]',
                    fecha === hoyIso
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-foreground/80',
                  )}
                >
                  Hoy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFecha(mananaIso);
                    syncQuery({ fecha: mananaIso });
                  }}
                  className={cn(
                    'cursor-pointer rounded-full px-2 py-0.5 text-[11px]',
                    fecha === mananaIso
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-foreground/80',
                  )}
                >
                  Mañana
                </button>
              </span>
            </div>
            <input
              type="date"
              aria-label="Fecha de salida"
              value={fecha}
              onChange={(e) => {
                setFecha(e.target.value);
                syncQuery({ fecha: e.target.value });
              }}
              className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div className="space-y-1">
            <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Pasajeros
            </span>
            <div className="flex h-10 items-center justify-between gap-2 rounded-sm border border-border bg-background/60 px-2">
              <button
                type="button"
                aria-label="Reducir pasajeros"
                onClick={() => {
                  const next = Math.max(1, pasajeros - 1);
                  setPasajeros(next);
                  syncQuery({ pasajeros: next });
                }}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-sm font-semibold hover:bg-muted active:scale-[0.97]"
              >
                −
              </button>
              <span className="tabular-nums min-w-[2ch] text-center text-sm font-semibold">
                {pasajeros}
              </span>
              <button
                type="button"
                aria-label="Aumentar pasajeros"
                onClick={() => {
                  const next = Math.min(6, pasajeros + 1);
                  setPasajeros(next);
                  syncQuery({ pasajeros: next });
                }}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-sm font-semibold hover:bg-muted active:scale-[0.97]"
              >
                +
              </button>
            </div>
          </div>

          <Button type="submit" className="h-10 px-5">
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>Filtrar</span>
          </Button>
        </form>
      </BentoCard>

      {/* Filtros por horario, clase y ordenamiento */}
      <BentoCard className="flex flex-wrap items-center justify-between gap-4 p-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Filter className="h-3.5 w-3.5" aria-hidden="true" />
            Horario:
          </span>
          {FRANJAS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFranja(item.id)}
              className={cn(
                'cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors duration-150',
                franja === item.id
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted/70 text-foreground/85 hover:bg-muted',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {CLASES.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setClase(item);
                  syncQuery({ clase: item });
                }}
                className={cn(
                  'cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors duration-150',
                  clase === item
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted/70 text-foreground/85 hover:bg-muted',
                )}
              >
                {item}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Orden:</span>
            <select
              value={orden}
              onChange={(e) => setOrden(e.target.value as OrdenViaje)}
              className="h-8 rounded-full border border-border bg-background/70 px-3 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="salida-asc">Salida más próxima</option>
              <option value="precio-asc">Menor precio</option>
              <option value="precio-desc">Mayor precio</option>
            </select>
          </label>
        </div>
      </BentoCard>

      {/* Resultados */}
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="tabular-nums">
          {viajesFiltrados.length}{' '}
          {viajesFiltrados.length === 1
            ? 'salida encontrada'
            : 'salidas encontradas'}
        </span>
        {(origen || destino || fecha || franja !== 'todos' || clase !== 'Todas') && (
          <button
            type="button"
            onClick={handleClearFilters}
            className="cursor-pointer font-medium text-primary underline-offset-4 hover:underline dark:text-secondary"
          >
            Limpiar filtros
          </button>
        )}
      </div>

      {isLoading && (
        <BentoCard className="p-8 text-sm text-muted-foreground">
          Consultando salidas programadas...
        </BentoCard>
      )}

      {isError && (
        <BentoCard className="border-destructive/40 p-8 text-sm text-destructive">
          No pudimos consultar los viajes disponibles. Intenta nuevamente.
        </BentoCard>
      )}

      {!isLoading && !isError && viajesFiltrados.length === 0 && (
        <BentoCard className="flex flex-col items-start justify-between gap-4 p-8 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold">
              Sin salidas con esos filtros
            </h2>
            <p className="text-sm text-muted-foreground">
              Prueba otra fecha, cambia la franja horaria o limpia los filtros
              para ver todas las rutas disponibles.
            </p>
          </div>
          <Button variant="outline" onClick={handleClearFilters}>
            Mostrar todas las rutas
          </Button>
        </BentoCard>
      )}

      {!isLoading && !isError && viajesFiltrados.length > 0 && (
        <ul className="space-y-4">
          {viajesFiltrados.map((viaje) => {
            const cupos = viaje.cuposDisponibles ?? 10;
            const cupoCritico = cupos <= 4;
            const totalEstimado = viaje.precio * pasajeros;
            const seatsUrl = `/asientos?viaje=${viaje.idViaje}&pasajeros=${pasajeros}`;

            return (
              <li key={viaje.idViaje}>
                <BentoCard className="interactive-hover grid items-center gap-6 p-6 md:grid-cols-[1.2fr_1fr_auto]">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-secondary/25 px-3 py-0.5 text-xs font-medium text-foreground">
                        {viaje.claseServicio ?? 'Estándar'}
                      </span>
                      {viaje.placaBus && (
                        <span className="tabular-nums text-xs text-muted-foreground">
                          Bus {viaje.placaBus}
                        </span>
                      )}
                      <span
                        className={cn(
                          'tabular-nums rounded-full px-2.5 py-0.5 text-xs font-medium',
                          cupoCritico
                            ? 'bg-destructive/15 text-destructive'
                            : 'bg-muted text-foreground/85',
                        )}
                      >
                        {cupos} {cupos === 1 ? 'silla libre' : 'sillas libres'}
                      </span>
                    </div>

                    <h2 className="font-display text-xl font-semibold">
                      {viaje.origen} → {viaje.destino}
                    </h2>

                    {viaje.amenidades && viaje.amenidades.length > 0 && (
                      <p className="text-xs text-muted-foreground">
                        {viaje.amenidades.join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-4 border-y border-border py-3 md:border-y-0 md:border-x md:px-6 md:py-0">
                    <div>
                      <p className="tabular-nums text-xl font-semibold">
                        {formatTimeShort(viaje.fechaSalida)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {viaje.origen}
                      </p>
                    </div>

                    <div className="flex flex-1 flex-col items-center gap-1 text-xs text-muted-foreground">
                      <span className="tabular-nums inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {formatDuration(viaje.duracionMin)}
                      </span>
                      <span className="h-px w-full bg-border" />
                    </div>

                    <div className="text-right">
                      <p className="tabular-nums text-xl font-semibold">
                        {getArrivalTimeShort(
                          viaje.fechaSalida,
                          viaje.duracionMin,
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {viaje.destino}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-4 md:flex-col md:items-end">
                    <div className="md:text-right">
                      <p className="tabular-nums text-2xl font-bold">
                        ${viaje.precio.toLocaleString('es-CO')}
                      </p>
                      <p className="tabular-nums text-xs text-muted-foreground">
                        {pasajeros > 1
                          ? `Total (${pasajeros}): $${totalEstimado.toLocaleString('es-CO')}`
                          : 'Tarifa por pasajero'}
                      </p>
                    </div>

                    <Link to={seatsUrl}>
                      <Button className="border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]">
                        <span>Seleccionar silla</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </Link>
                  </div>
                </BentoCard>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
