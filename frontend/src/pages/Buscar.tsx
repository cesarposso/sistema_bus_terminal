import {
  type FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Bus,
  CalendarX2,
  Clock,
  Filter,
  MapPin,
  Search,
  Users,
} from 'lucide-react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import { Link, useSearchParams } from 'react-router-dom';

import { EmptyState } from '@/components/shared/EmptyState';
import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import {
  ComboboxPopover,
  DatePickerPopover,
  type SelectOption,
  SelectPopover,
} from '@/components/ui/popover-dropdown';
import { useOnboardingStore } from '@/features/onboarding/onboarding.store';
import { useBuscarViajes, useCiudades } from '@/hooks/useViajes';
import {
  computeDurationMinutes,
  formatDuration,
  formatTimeShort,
  getLocalDateIso,
} from '@/lib/date';
import { getDestinationMedia } from '@/lib/destinationImages';
import { getDioramaFrameUrl, TOTAL_DIORAMA_FRAMES } from '@/lib/frames';
import { sanitizeLetters } from '@/lib/inputValidation';
import { cn } from '@/lib/utils';
import { ciudadesMock } from '@/mocks/data/ciudades';
import type { Viaje } from '@/types';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const MAX_PASAJEROS = 5;
const CARD_OFFSET_PX = 20;

type FranjaHoraria = 'todos' | 'manana' | 'tarde' | 'noche';
type OrdenViaje = 'precio-asc' | 'precio-desc' | 'salida-asc';

const FRANJAS: { id: FranjaHoraria; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'manana', label: 'Mañana (05–11h)' },
  { id: 'tarde', label: 'Tarde (12–17h)' },
  { id: 'noche', label: 'Noche (18–23h)' },
];

const ORDEN_OPTIONS: readonly SelectOption<OrdenViaje>[] = [
  { value: 'salida-asc', label: 'Salida más próxima' },
  { value: 'precio-asc', label: 'Menor precio' },
  { value: 'precio-desc', label: 'Mayor precio' },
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

function toBogotaDateIso(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate.slice(0, 10);
  return parsed.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

interface ViajeCardProps {
  viaje: Viaje;
  index: number;
  pasajeros: number;
  reduceMotion: boolean;
}

function ViajeCard({
  viaje,
  index,
  pasajeros,
  reduceMotion,
}: ViajeCardProps) {
  const itemRef = useRef<HTMLLIElement | null>(null);
  // Se observa el <li> sin transform para evitar disparos dobles en el borde del viewport.
  const isInView = useInView(itemRef, {
    once: false,
    amount: 0.2,
    margin: '30px 0px 30px 0px',
  });

  const tieneCupos = viaje.cuposDisponibles != null;
  const cupos = viaje.cuposDisponibles ?? 0;
  const agotado = tieneCupos && cupos === 0;
  const sinCupoSuficiente = tieneCupos && cupos > 0 && cupos < pasajeros;
  const cupoCritico = tieneCupos && cupos <= 4;
  const duracionMin =
    viaje.duracionMin ??
    computeDurationMinutes(
      viaje.fechaHoraSalida,
      viaje.fechaHoraLlegadaEstimada,
    );
  const totalEstimado = viaje.precio * pasajeros;
  const seatsUrl = `/asientos?viaje=${viaje.idViaje}&pasajeros=${pasajeros}`;
  const destinationMedia = getDestinationMedia(viaje.destino);
  const offsetX = index % 2 === 0 ? -CARD_OFFSET_PX : CARD_OFFSET_PX;
  const visible = reduceMotion || isInView;

  return (
    <li ref={itemRef}>
      <motion.div
        initial={
          reduceMotion ? false : { opacity: 0, x: offsetX, scale: 0.97 }
        }
        animate={
          visible
            ? { opacity: 1, x: 0, scale: 1 }
            : { opacity: 0, x: offsetX, scale: 0.97 }
        }
        transition={
          reduceMotion
            ? { duration: 0 }
            : {
              duration: visible ? 0.32 : 0.15,
              ease: EASE_OUT,
            }
        }
      >
        <BentoCard className="interactive-hover grid items-center gap-4 p-4 sm:gap-5 sm:p-5 md:grid-cols-[148px_1.05fr_1fr_auto] lg:grid-cols-[172px_1.1fr_1fr_auto]">
          <div className="relative h-36 w-full overflow-hidden rounded-[18px] border border-border/70 bg-muted md:h-28">
            <img
              src={destinationMedia.src}
              alt={destinationMedia.alt}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-300 ease-[var(--ease-out)] group-hover:scale-[1.03]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#2F3E46]/70 via-transparent to-transparent"
            />
            <span className="absolute bottom-2 left-2.5 max-w-[calc(100%-1.25rem)] truncate rounded-full border border-[#CAD2C5]/25 bg-[#2F3E46]/75 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm">
              {viaje.destino}
            </span>
          </div>

          <div className="min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {viaje.placaBus && (
                <span className="tabular-nums text-xs text-muted-foreground">
                  Bus {viaje.placaBus}
                </span>
              )}
              <span
                className={cn(
                  'tabular-nums rounded-full px-2.5 py-0.5 text-xs font-medium',
                  agotado || cupoCritico
                    ? 'bg-destructive/15 text-destructive'
                    : tieneCupos
                      ? 'bg-muted text-foreground/85'
                      : 'bg-[#84A98C]/15 text-[#354F52] dark:text-[#84A98C]',
                )}
              >
                {agotado
                  ? 'Agotado'
                  : tieneCupos
                    ? `${cupos}${viaje.capacidadTotal != null ? ` de ${viaje.capacidadTotal}` : ''} ${cupos === 1 ? 'silla libre' : 'sillas libres'}`
                    : 'Disponible'}
              </span>
            </div>

            <h2 className="font-display text-lg font-semibold sm:text-xl">
              {viaje.origen} → {viaje.destino}
            </h2>
          </div>

          <div className="flex min-w-0 items-center gap-2.5 border-y border-border py-3 sm:gap-4 md:border-y-0 md:border-x md:px-6 md:py-0">
            <div className="min-w-0 shrink-0">
              <p className="tabular-nums text-lg font-semibold sm:text-xl">
                {formatTimeShort(viaje.fechaHoraSalida)}
              </p>
              <p className="max-w-[92px] truncate text-xs text-muted-foreground sm:max-w-[120px]">
                {viaje.origen}
              </p>
            </div>

            <div className="flex min-w-[56px] flex-1 flex-col items-center gap-1.5 text-xs text-muted-foreground">
              <span className="tabular-nums inline-flex items-center gap-1 whitespace-nowrap">
                <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                {formatDuration(duracionMin)}
              </span>
              <span
                className="flex w-full items-center"
                aria-label={`Ruta de ${viaje.origen} hacia ${viaje.destino}`}
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full border-[1.5px] border-primary bg-background dark:border-secondary"
                />
                <span
                  aria-hidden="true"
                  className="h-[1.5px] flex-1 bg-gradient-to-r from-primary/55 via-primary/85 to-primary dark:from-secondary/55 dark:via-secondary/85 dark:to-secondary"
                />
                <svg
                  viewBox="0 0 10 10"
                  aria-hidden="true"
                  className="-ml-1 h-2.5 w-2.5 shrink-0 text-primary dark:text-secondary"
                >
                  <path
                    d="M2 1.5L7.5 5L2 8.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            </div>

            <div className="min-w-0 shrink-0 text-right">
              <p className="tabular-nums text-lg font-semibold sm:text-xl">
                {viaje.fechaHoraLlegadaEstimada
                  ? formatTimeShort(viaje.fechaHoraLlegadaEstimada)
                  : getArrivalTimeShort(viaje.fechaHoraSalida, duracionMin)}
              </p>
              <p className="max-w-[92px] truncate text-xs text-muted-foreground sm:max-w-[120px]">
                {viaje.destino}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 md:flex-col md:items-end">
            <div className="md:text-right">
              <p className="tabular-nums text-xl font-bold sm:text-2xl">
                ${viaje.precio.toLocaleString('es-CO')}
              </p>
              <p className="tabular-nums text-xs text-muted-foreground">
                {pasajeros > 1
                  ? `Total (${pasajeros}): $${totalEstimado.toLocaleString('es-CO')}`
                  : 'Tarifa por pasajero'}
              </p>
            </div>

            {agotado || sinCupoSuficiente ? (
              <Button
                type="button"
                disabled
                variant="outline"
                className="cursor-not-allowed opacity-65"
              >
                <span>
                  {agotado
                    ? 'Agotado'
                    : `Solo ${cupos} ${cupos === 1 ? 'disponible' : 'disponibles'}`}
                </span>
              </Button>
            ) : (
              <Link to={seatsUrl}>
                <Button className="border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]">
                  <span>Seleccionar silla</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
            )}
          </div>
        </BentoCard>
      </motion.div>
    </li>
  );
}

export function Buscar() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: ciudades = ciudadesMock } = useCiudades();
  const reduceMotion = Boolean(useReducedMotion());
  const setBuscarIntroReady = useOnboardingStore((s) => s.setBuscarIntroReady);

  useEffect(() => {
    setBuscarIntroReady(true);
    return () => {
      setBuscarIntroReady(false);
    };
  }, [setBuscarIntroReady]);

  const hoyIso = getLocalDateIso(0);
  const mananaIso = getLocalDateIso(1);

  const initialOrigen = searchParams.get('origen') ?? '';
  const initialDestino = searchParams.get('destino') ?? '';
  const initialFecha = searchParams.get('fecha') ?? '';
  const initialPasajeros = Math.min(
    MAX_PASAJEROS,
    Math.max(1, Number(searchParams.get('pasajeros')) || 1),
  );

  const [origen, setOrigen] = useState(initialOrigen);
  const [destino, setDestino] = useState(initialDestino);
  const [cityWarning, setCityWarning] = useState<string | null>(null);
  const [fecha, setFecha] = useState(initialFecha);
  const [pasajeros, setPasajeros] = useState(initialPasajeros);
  const [franja, setFranja] = useState<FranjaHoraria>('todos');
  const [orden, setOrden] = useState<OrdenViaje>('salida-asc');

  const idOrigen = useMemo(() => {
    const q = normalizeText(origen);
    return q
      ? ciudades.find((c) => normalizeText(c.nombre) === q)?.idCiudad
      : undefined;
  }, [ciudades, origen]);

  const idDestino = useMemo(() => {
    const q = normalizeText(destino);
    return q
      ? ciudades.find((c) => normalizeText(c.nombre) === q)?.idCiudad
      : undefined;
  }, [ciudades, destino]);

  const {
    data: viajes = [],
    isLoading,
    isError,
    refetch,
  } = useBuscarViajes({
    idOrigen,
    idDestino,
    fecha: fecha.trim() || undefined,
  });

  const syncQuery = (next: {
    origen?: string;
    destino?: string;
    fecha?: string;
    pasajeros?: number;
  }) => {
    const params = new URLSearchParams();
    const o = (next.origen ?? origen).trim();
    const d = (next.destino ?? destino).trim();
    const f = next.fecha ?? fecha;
    const p = next.pasajeros ?? pasajeros;

    if (o) params.set('origen', o);
    if (d) params.set('destino', d);
    if (f) params.set('fecha', f);
    if (p > 1) params.set('pasajeros', String(p));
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
    setOrden('salida-asc');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const viajesFiltrados = useMemo<Viaje[]>(() => {
    const qOrigen = normalizeText(origen);
    const qDestino = normalizeText(destino);

    const filtered = viajes.filter((viaje) => {
      if (qOrigen && !normalizeText(viaje.origen).includes(qOrigen)) {
        return false;
      }
      if (qDestino && !normalizeText(viaje.destino).includes(qDestino)) {
        return false;
      }
      if (fecha && toBogotaDateIso(viaje.fechaHoraSalida) !== fecha) {
        return false;
      }
      if (!matchesFranja(viaje.fechaHoraSalida, franja)) {
        return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (orden === 'precio-asc') return a.precio - b.precio;
      if (orden === 'precio-desc') return b.precio - a.precio;
      return (
        new Date(a.fechaHoraSalida).getTime() -
        new Date(b.fechaHoraSalida).getTime()
      );
    });
  }, [destino, fecha, franja, orden, origen, viajes]);

  return (
    <div className="isolate space-y-6">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10">
        <img
          src={getDioramaFrameUrl(TOTAL_DIORAMA_FRAMES)}
          alt=""
          className="h-full w-full object-cover opacity-10"
        />
      </div>

      <div className="space-y-1">
        <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
          Horarios y rutas disponibles
        </h1>

        <p className="text-sm text-muted-foreground">
          Compara horarios, tarifas y sillas disponibles antes de reservar.
        </p>
      </div>

      {/* Barra Bento de búsqueda */}
      <div>
        <BentoCard data-tour="buscar-form" className="p-4 sm:p-6">
          <form
            onSubmit={handleSubmit}
            className="grid items-end gap-3 lg:grid-cols-[1fr_auto_1fr_1.15fr_auto_auto]"
          >
            <div className="space-y-1">
              <label
                htmlFor="buscar-origen"
                className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Origen</span>
              </label>
              <ComboboxPopover
                id="buscar-origen"
                name="origen"
                ariaLabel="Ciudad de origen"
                value={origen}
                suggestions={ciudades.map((c) => ({
                  value: c.nombre,
                  subtitle: c.departamento,
                }))}
                onChange={(raw) => {
                  const res = sanitizeLetters(raw);
                  setOrigen(res.value);
                  setCityWarning(res.warning);
                }}
                placeholder="Cualquier ciudad"
              />
            </div>

            <button
              type="button"
              onClick={handleSwap}
              aria-label="Intercambiar origen y destino"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-border bg-background/60 text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-muted active:scale-[0.97]"
            >
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="space-y-1">
              <label
                htmlFor="buscar-destino"
                className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Destino</span>
              </label>
              <ComboboxPopover
                id="buscar-destino"
                name="destino"
                ariaLabel="Ciudad de destino"
                value={destino}
                suggestions={ciudades.map((c) => ({
                  value: c.nombre,
                  subtitle: c.departamento,
                }))}
                onChange={(raw) => {
                  const res = sanitizeLetters(raw);
                  setDestino(res.value);
                  setCityWarning(res.warning);
                }}
                placeholder="Cualquier ciudad"
              />
            </div>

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
              <DatePickerPopover
                id="buscar-fecha"
                ariaLabel="Fecha de salida"
                placeholder="Cualquier fecha"
                allowClear
                value={fecha}
                onChange={(nextFecha) => {
                  setFecha(nextFecha);
                  syncQuery({ fecha: nextFecha });
                }}
                triggerClassName="bg-background/60"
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
                    const next = Math.min(MAX_PASAJEROS, pasajeros + 1);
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
          {cityWarning && (
            <p
              role="alert"
              className="mt-2 text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {cityWarning}
            </p>
          )}
        </BentoCard>
      </div>

      {/* Filtros por horario, clase y ordenamiento */}
      <div>
        <BentoCard
          data-tour="buscar-filtros"
          className="flex flex-wrap items-center justify-between gap-4 p-4 sm:px-6"
        >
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
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <label htmlFor="buscar-orden">Orden:</label>
              <div className="w-44">
                <SelectPopover
                  id="buscar-orden"
                  ariaLabel="Ordenar resultados"
                  value={orden}
                  options={ORDEN_OPTIONS}
                  onChange={setOrden}
                  triggerClassName="h-8 rounded-full bg-background/70 px-3 text-xs font-medium"
                />
              </div>
            </div>
          </div>
        </BentoCard>
      </div>

      {/* Resultados directos sin pantalla intermedia */}
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="tabular-nums">
          {isLoading
            ? 'Consultando salidas...'
            : isError
              ? ''
              : `${viajesFiltrados.length} ${viajesFiltrados.length === 1
                ? 'salida encontrada'
                : 'salidas encontradas'
              }`}
        </span>
        {(origen || destino || fecha || franja !== 'todos') && (
          <button
            type="button"
            onClick={handleClearFilters}
            className="cursor-pointer font-medium text-foreground underline-offset-4 hover:underline dark:text-secondary"
          >
            Limpiar filtros
          </button>
        )}
      </div>

      <div data-tour="buscar-resultados">
        {isLoading && (
          <BentoCard className="p-8 text-sm text-muted-foreground">
            Consultando salidas programadas...
          </BentoCard>
        )}

        {isError && (
          <EmptyState
            icon={AlertTriangle}
            tone="danger"
            eyebrow="Error de consulta"
            title="No pudimos consultar los viajes"
            description="Ocurrio un problema al conectar con el servidor de rutas. Intenta nuevamente."
            action={{ label: 'Reintentar', onClick: () => void refetch() }}
          />
        )}

        {!isLoading && !isError && viajesFiltrados.length === 0 && (
          <EmptyState
            icon={
              origen || destino || fecha || franja !== 'todos'
                ? CalendarX2
                : Bus
            }
            title={
              origen || destino || fecha || franja !== 'todos'
                ? 'Sin salidas con esos filtros'
                : 'No hay salidas programadas por ahora'
            }
            description={
              origen || destino || fecha || franja !== 'todos'
                ? 'Prueba otra fecha, cambia la franja horaria o limpia los filtros para ver todo el catalogo.'
                : 'No encontramos viajes activos disponibles en este momento. Vuelve a intentarlo en unos segundos.'
            }
            action={
              origen || destino || fecha || franja !== 'todos'
                ? { label: 'Mostrar todas las salidas', onClick: handleClearFilters }
                : { label: 'Actualizar catalogo', onClick: () => void refetch() }
            }
          />
        )}

        {!isLoading && !isError && viajesFiltrados.length > 0 && (
          <ul className="space-y-4 overflow-x-clip">
            {viajesFiltrados.map((viaje, index) => (
              <ViajeCard
                key={viaje.idViaje}
                viaje={viaje}
                index={index}
                pasajeros={pasajeros}
                reduceMotion={reduceMotion}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
