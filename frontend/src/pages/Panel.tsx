import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Bus,
  MapPin,
  Pencil,
  Plus,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { createPortal } from 'react-dom';

import { type BusRespuesta, type ConductorRespuesta } from '@/api';
import { EmptyState } from '@/components/shared/EmptyState';
import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import {
  BusesAdminTab,
  ConductoresAdminTab,
  RutasAdminTab,
} from '@/features/admin/OperacionCrudTabs';
import {
  classifyOperationError,
  type FormFeedback,
} from '@/features/admin/operationErrors';
import {
  type AccionEstadoViaje,
  useAsignarBus,
  useAsignarConductor,
  useBuses,
  useCambiarEstadoViaje,
  useConductores,
  useCrearViaje,
  useRutas,
  useViajesAdmin,
} from '@/hooks/useViajes';
import { formatTimeShort, getLocalDateIso } from '@/lib/date';
import {
  CIUDADES_COLOMBIA,
  COLOMBIA_BORDERS,
  findCityCoords,
  interpolateProjected,
  projectCoordinates,
} from '@/lib/geoColombia';
import { cn } from '@/lib/utils';
import type { EstadoViaje, Viaje } from '@/types';

type FiltroFlota = 'TODOS' | 'CRITICOS' | 'NORMALES';
type PanelTab = 'viajes' | 'rutas' | 'buses' | 'conductores';

const PANEL_TABS: readonly { id: PanelTab; label: string }[] = [
  { id: 'viajes', label: 'Viajes' },
  { id: 'rutas', label: 'Rutas' },
  { id: 'buses', label: 'Buses' },
  { id: 'conductores', label: 'Conductores' },
];

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

const ESTADO_BADGE: Record<EstadoViaje, string> = {
  PROGRAMADO: 'bg-[#84A98C]/15 text-[#354F52] dark:text-[#84A98C]',
  EN_CURSO: 'bg-[#C5A880]/20 text-[#856033] dark:text-[#C5A880]',
  FINALIZADO: 'bg-muted text-muted-foreground',
  CANCELADO: 'bg-destructive/15 text-destructive',
};

interface ViajeFormState {
  idRuta: string;
  fechaSalida: string;
  horaSalida: string;
  precio: string;
  idBus: string;
  idConductor: string;
  estado: EstadoViaje;
}

function getAllowedStates(current: EstadoViaje): readonly EstadoViaje[] {
  if (current === 'PROGRAMADO') return ['PROGRAMADO', 'EN_CURSO', 'CANCELADO'];
  if (current === 'EN_CURSO') return ['EN_CURSO', 'FINALIZADO'];
  return [current];
}

function toBogotaDateIso(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return getLocalDateIso(1);
  return parsed.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
}

function formatDateBogota(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return 'Fecha no valida';
  return parsed.toLocaleDateString('es-CO', {
    timeZone: 'America/Bogota',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function computeTripProgress(
  viaje: Viaje,
  index: number,
  nowMs: number,
): number {
  const startMs = new Date(viaje.fechaHoraSalida).getTime();
  const endMs = new Date(viaje.fechaHoraLlegadaEstimada).getTime();
  if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
    const real = (nowMs - startMs) / (endMs - startMs);
    if (real > 0.05 && real < 0.95) {
      return real;
    }
  }
  return 0.2 + (((viaje.idViaje * 37 + index * 23) % 60) / 100);
}

interface SpeedometerGaugeProps {
  label: string;
  valueText: string;
  subtitle: string;
  percent: number;
  critical?: boolean;
  reduceMotion: boolean;
}

function SpeedometerGauge({
  label,
  valueText,
  subtitle,
  percent,
  critical = false,
  reduceMotion,
}: SpeedometerGaugeProps) {
  const clamped = Math.max(0, Math.min(100, percent));
  // Semicírculo radio 54 -> longitud arco = PI * 54 ≈ 169.65
  const arcLen = Math.PI * 54;
  const targetOffset = arcLen * (1 - clamped / 100);

  return (
    <BentoCard className="flex flex-col items-center p-5 text-center sm:p-6">
      <p className="text-xs font-semibold tracking-[0.12em] text-muted-foreground uppercase">
        {label}
      </p>

      <div className="relative mt-3 flex w-full max-w-[190px] flex-col items-center">
        <svg
          viewBox="0 0 140 82"
          className="w-full overflow-visible"
          aria-hidden="true"
        >
          {/* Escala neutra base (The Critical Signal Rule) */}
          <path
            d="M 16 72 A 54 54 0 0 1 124 72"
            fill="none"
            stroke="currentColor"
            strokeWidth="10"
            strokeLinecap="round"
            className="text-border"
          />
          {/* Arco activo: solo el dato crítico enciende #E11D48 / #D96B43 */}
          <motion.path
            d="M 16 72 A 54 54 0 0 1 124 72"
            fill="none"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={arcLen}
            initial={
              reduceMotion
                ? { strokeDashoffset: targetOffset }
                : { strokeDashoffset: arcLen }
            }
            animate={{ strokeDashoffset: targetOffset }}
            transition={
              reduceMotion ? { duration: 0 } : { duration: 0.55, ease: EASE_OUT }
            }
            className={
              critical
                ? 'stroke-[#E11D48] dark:stroke-[#FB7185]'
                : 'stroke-[#52796F] dark:stroke-[#84A98C]'
            }
          />
        </svg>

        <span
          className={cn(
            'tabular-nums -mt-7 font-display text-3xl font-bold tracking-tight',
            critical && 'text-destructive',
          )}
        >
          {valueText}
        </span>
      </div>

      <p className="tabular-nums mt-2 text-xs text-muted-foreground">
        {subtitle}
      </p>
    </BentoCard>
  );
}

// Se proyecta en 0-100 y se dibuja en un svg anidado (viewBox 0 0 100 100) porque `points` no admite porcentajes.
const COLOMBIA_SILUETA_POINTS = COLOMBIA_BORDERS.map((p) => {
  const { x, y } = projectCoordinates(p.lat, p.lon);
  return `${x.toFixed(2)},${y.toFixed(2)}`;
}).join(' ');

interface ProjectedRoute {
  key: string;
  a: { x: number; y: number };
  b: { x: number; y: number };
}

interface ProjectedBus {
  viaje: Viaje;
  routeKey: string;
  pos: { x: number; y: number };
  progressPct: number;
  critico: boolean;
}

function FleetGeoMap({
  viajes,
  reduceMotion,
}: {
  viajes: Viaje[];
  reduceMotion: boolean;
}) {
  const [nowMs] = useState(() => Date.now());
  const [hoveredId, setHoveredId] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const cityNodes = useMemo(
    () =>
      Object.entries(CIUDADES_COLOMBIA).map(([nombre, geo]) => ({
        nombre,
        pos: projectCoordinates(geo.lat, geo.lon),
      })),
    [],
  );

  const { routes, buses } = useMemo(() => {
    const routeMap = new Map<string, ProjectedRoute>();
    const busList: ProjectedBus[] = [];

    const activos = viajes.filter(
      (v) => v.estado !== 'CANCELADO' && v.estado !== 'FINALIZADO',
    );

    activos.forEach((viaje, idx) => {
      const originGeo = findCityCoords(viaje.origen);
      const destGeo = findCityCoords(viaje.destino);
      if (!originGeo || !destGeo) return;

      const a = projectCoordinates(originGeo.lat, originGeo.lon);
      const b = projectCoordinates(destGeo.lat, destGeo.lon);
      const routeKey = [viaje.origen.trim(), viaje.destino.trim()]
        .sort()
        .join('->');

      if (!routeMap.has(routeKey)) {
        routeMap.set(routeKey, { key: routeKey, a, b });
      }

      const progress = computeTripProgress(viaje, idx, nowMs);
      busList.push({
        viaje,
        routeKey,
        pos: interpolateProjected(a, b, progress),
        progressPct: Math.round(progress * 100),
        critico:
          viaje.cuposDisponibles != null && viaje.cuposDisponibles <= 4,
      });
    });

    return {
      routes: Array.from(routeMap.values()),
      buses: busList,
    };
  }, [nowMs, viajes]);

  const activeBus =
    buses.find((b) => b.viaje.idViaje === (hoveredId ?? selectedId)) ?? null;

  return (
    <BentoCard className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="inline-flex items-center gap-2 font-display text-lg font-semibold">
            <MapPin
              className="h-4 w-4 text-primary dark:text-[#84A98C]"
              aria-hidden="true"
            />
            <span>Mapa de Flota en Tiempo Real</span>
          </h2>
          <p className="text-xs text-muted-foreground">
            Red geoespacial proyectada sobre Colombia. Pasa el cursor sobre un
            marcador para inspeccionar su telemetría.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#84A98C]" />
            <span>En ruta</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-destructive" />
            <span>Cupo crítico</span>
          </span>
        </div>
      </div>

      <div className="relative mx-auto aspect-[4/5] w-full max-w-md overflow-hidden rounded-2xl border border-[#84A98C]/20 bg-[#2F3E46]">
        {/* Red SVG en coordenadas porcentuales sin distorsión respecto al overlay */}
        <svg
          width="100%"
          height="100%"
          preserveAspectRatio="xMidYMid meet"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <defs>
            <pattern
              id="panel-fleet-grid"
              width="36"
              height="36"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 36 0 L 0 0 0 36"
                fill="none"
                stroke="rgba(132, 169, 140, 0.10)"
                strokeWidth="1"
              />
            </pattern>
            <radialGradient id="panel-fleet-glow" cx="50%" cy="48%" r="65%">
              <stop offset="0%" stopColor="rgba(47, 62, 70, 0.65)" />
              <stop offset="100%" stopColor="rgba(22, 32, 37, 0.96)" />
            </radialGradient>
          </defs>

          <rect width="100%" height="100%" fill="url(#panel-fleet-glow)" />
          <rect width="100%" height="100%" fill="url(#panel-fleet-grid)" />

          <svg
            x="0"
            y="0"
            width="100%"
            height="100%"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <polygon
              points={COLOMBIA_SILUETA_POINTS}
              fill="rgba(255, 255, 255, 0.02)"
              stroke="rgba(255, 255, 255, 0.08)"
              strokeWidth="1"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>

          {routes.map((route) => {
            const highlighted = activeBus?.routeKey === route.key;
            const strokeColor = highlighted
              ? activeBus?.critico
                ? 'rgba(225, 29, 72, 0.6)'
                : 'rgba(132, 169, 140, 0.65)'
              : 'rgba(132, 169, 140, 0.28)';

            return (
              <line
                key={route.key}
                x1={`${route.a.x}%`}
                y1={`${route.a.y}%`}
                x2={`${route.b.x}%`}
                y2={`${route.b.y}%`}
                stroke={strokeColor}
                strokeWidth={highlighted ? 2 : 1.5}
                strokeDasharray="4 5"
              />
            );
          })}
        </svg>

        {/* Nodos geográficos de ciudades */}
        <div className="pointer-events-none absolute inset-0">
          {cityNodes.map((city) => {
            const labelLeft = city.pos.x < 32;
            return (
              <div
                key={city.nombre}
                style={{ left: `${city.pos.x}%`, top: `${city.pos.y}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2"
              >
                <span className="block h-2 w-2 rounded-full border border-[#84A98C]/80 bg-[#1B252A]" />
                <span
                  className={cn(
                    'absolute top-1/2 -translate-y-1/2 whitespace-nowrap text-[10px] font-medium tracking-wide text-[#CAD2C5]/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]',
                    labelLeft ? 'right-3' : 'left-3',
                  )}
                >
                  {city.nombre}
                </span>
              </div>
            );
          })}
        </div>

        {/* Marcadores de flota interpolados en ruta */}
        <div className="pointer-events-none absolute inset-0">
          {buses.map((bus) => {
            const { viaje, pos, critico } = bus;
            const isActive = activeBus?.viaje.idViaje === viaje.idViaje;

            return (
              <button
                key={viaje.idViaje}
                type="button"
                onMouseEnter={() => setHoveredId(viaje.idViaje)}
                onMouseLeave={() =>
                  setHoveredId((prev) =>
                    prev === viaje.idViaje ? null : prev,
                  )
                }
                onFocus={() => setHoveredId(viaje.idViaje)}
                onBlur={() =>
                  setHoveredId((prev) =>
                    prev === viaje.idViaje ? null : prev,
                  )
                }
                onClick={() =>
                  setSelectedId((prev) =>
                    prev === viaje.idViaje ? null : viaje.idViaje,
                  )
                }
                aria-label={`Bus ${viaje.placaBus ?? viaje.idViaje}: ${viaje.origen} a ${viaje.destino}`}
                style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                className="pointer-events-auto absolute z-10 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#84A98C]"
              >
                <span className="relative flex h-4 w-4 items-center justify-center">
                  {!reduceMotion && (
                    <span
                      className={cn(
                        'motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full opacity-65',
                        critico ? 'bg-destructive' : 'bg-[#84A98C]',
                      )}
                    />
                  )}
                  <span
                    className={cn(
                      'animate-pulse relative inline-flex h-3 w-3 rounded-full border border-white/85 transition-transform duration-150 ease-[var(--ease-out)]',
                      critico ? 'bg-destructive' : 'bg-[#84A98C]',
                      isActive && 'scale-125 ring-4 ring-[#84A98C]/35',
                    )}
                  />
                </span>
              </button>
            );
          })}
        </div>

        {/* Tooltip interactivo estilo Bento */}
        <AnimatePresence>
          {activeBus && (
            <motion.div
              key={activeBus.viaje.idViaje}
              role="status"
              initial={reduceMotion ? false : { opacity: 0, y: 4, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
              transition={{ duration: reduceMotion ? 0 : 0.16, ease: EASE_OUT }}
              style={{
                left: `${Math.min(activeBus.pos.x + 2.5, 45)}%`,
                top: `${Math.max(12, Math.min(activeBus.pos.y, 74))}%`,
              }}
              className="pointer-events-none absolute z-20 w-[220px] rounded-xl border border-[#84A98C]/25 bg-[#1B252A]/95 p-3.5 text-xs text-[#CAD2C5] shadow-[var(--shadow-bento)] backdrop-blur-md max-sm:inset-x-3 max-sm:top-auto max-sm:bottom-3 max-sm:left-3 max-sm:w-auto"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-display text-sm font-semibold text-white">
                  {activeBus.viaje.origen} → {activeBus.viaje.destino}
                </p>
                <span className="tabular-nums shrink-0 rounded-full bg-[#2F3E46] px-2 py-0.5 text-[10px] font-medium text-[#84A98C]">
                  {activeBus.progressPct}% ruta
                </span>
              </div>
              <p className="tabular-nums mt-1 text-[#A6B8AF]">
                Bus {activeBus.viaje.placaBus ?? `ID-${activeBus.viaje.idViaje}`}{' '}
                · Salida {formatTimeShort(activeBus.viaje.fechaHoraSalida)}
              </p>
              <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-2">
                <span
                  className={cn(
                    'tabular-nums font-semibold',
                    activeBus.critico ? 'text-destructive' : 'text-[#84A98C]',
                  )}
                >
                  {activeBus.viaje.cuposDisponibles != null
                    ? `${activeBus.viaje.cuposDisponibles} sillas libres`
                    : 'Sin bus asignado'}
                </span>
                <span className="text-[11px] text-[#A6B8AF]">
                  {activeBus.viaje.estado}
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </BentoCard>
  );
}

export function Panel() {
  const reduceMotion = Boolean(useReducedMotion());
  const { data: viajes = [], isLoading, isError, refetch } = useViajesAdmin();
  const { data: rutas = [] } = useRutas(true);
  const { data: buses = [] } = useBuses();
  const { data: conductores = [] } = useConductores();

  const crearViaje = useCrearViaje();
  const asignarBus = useAsignarBus();
  const asignarConductor = useAsignarConductor();
  const cambiarEstado = useCambiarEstadoViaje();

  const [activeTab, setActiveTab] = useState<PanelTab>('viajes');
  const [filtro, setFiltro] = useState<FiltroFlota>('TODOS');
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);
  const [panelFeedback, setPanelFeedback] = useState<{
    message: string;
    tone: 'success' | 'danger' | 'warning';
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingViaje, setEditingViaje] = useState<Viaje | null>(null);
  const [form, setForm] = useState<ViajeFormState>(() => ({
    idRuta: '',
    fechaSalida: getLocalDateIso(1),
    horaSalida: '09:00',
    precio: '',
    idBus: '',
    idConductor: '',
    estado: 'PROGRAMADO',
  }));
  const [formError, setFormError] = useState<FormFeedback | null>(null);

  const isMutating =
    crearViaje.isPending ||
    asignarBus.isPending ||
    asignarConductor.isPending ||
    cambiarEstado.isPending;

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isMutating) {
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMutating, modalOpen]);

  const busesById = useMemo(() => {
    const map = new Map<number, BusRespuesta>();
    for (const b of buses) map.set(b.idBus, b);
    return map;
  }, [buses]);

  const conductoresById = useMemo(() => {
    const map = new Map<number, ConductorRespuesta>();
    for (const c of conductores) map.set(c.idConductor, c);
    return map;
  }, [conductores]);

  const busesActivos = useMemo(
    () => buses.filter((b) => b.estado === 'ACTIVO'),
    [buses],
  );
  const conductoresActivos = useMemo(
    () => conductores.filter((c) => c.estado === 'ACTIVO'),
    [conductores],
  );
  const rutasActivas = useMemo(
    () => rutas.filter((r) => r.activa),
    [rutas],
  );

  const viajesLista = useMemo(() => {
    return viajes.map((v) => {
      const bus = v.idBus ? busesById.get(v.idBus) : undefined;
      return {
        ...v,
        placaBus: bus?.placa ?? v.placaBus,
        capacidadTotal: v.capacidadTotal ?? bus?.capacidad ?? null,
        cuposDisponibles: v.cuposDisponibles ?? null,
      };
    });
  }, [busesById, viajes]);

  const metricas = useMemo(() => {
    const conCapacidad = viajesLista.filter(
      (v) => v.capacidadTotal != null && v.cuposDisponibles != null,
    );
    const totalCapacidad = conCapacidad.reduce(
      (acc, v) => acc + (v.capacidadTotal ?? 0),
      0,
    );
    const totalLibres = conCapacidad.reduce(
      (acc, v) => acc + (v.cuposDisponibles ?? 0),
      0,
    );
    const ocupadas = Math.max(0, totalCapacidad - totalLibres);
    const ocupacionPct =
      totalCapacidad > 0 ? Math.round((ocupadas / totalCapacidad) * 100) : 0;
    const criticos = viajesLista.filter(
      (v) => v.cuposDisponibles != null && v.cuposDisponibles <= 4,
    );
    const criticosPct =
      viajesLista.length > 0
        ? Math.round((criticos.length / viajesLista.length) * 100)
        : 0;
    const programadosCount = viajesLista.filter(
      (v) => v.estado === 'PROGRAMADO',
    ).length;
    const enCursoCount = viajesLista.filter(
      (v) => v.estado === 'EN_CURSO',
    ).length;
    const programadosPct =
      viajesLista.length > 0
        ? Math.round((programadosCount / viajesLista.length) * 100)
        : 0;

    return {
      ocupadas,
      totalCapacidad,
      ocupacionPct,
      criticosCount: criticos.length,
      criticosPct,
      programadosCount,
      enCursoCount,
      programadosPct,
    };
  }, [viajesLista]);

  const viajesVisibles = useMemo(() => {
    return viajesLista.filter((v) => {
      const esCritico = v.cuposDisponibles != null && v.cuposDisponibles <= 4;
      if (filtro === 'CRITICOS') return esCritico;
      if (filtro === 'NORMALES') return !esCritico;
      return true;
    });
  }, [filtro, viajesLista]);

  const openCreateModal = () => {
    const firstRuta = rutasActivas[0];
    setEditingViaje(null);
    setForm({
      idRuta: firstRuta ? String(firstRuta.idRuta) : '',
      fechaSalida: getLocalDateIso(1),
      horaSalida: '09:00',
      precio: firstRuta ? String(firstRuta.precioBase) : '',
      idBus: busesActivos[0] ? String(busesActivos[0].idBus) : '',
      idConductor: conductoresActivos[0]
        ? String(conductoresActivos[0].idConductor)
        : '',
      estado: 'PROGRAMADO',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (viaje: Viaje) => {
    setEditingViaje(viaje);
    setForm({
      idRuta: String(viaje.idRuta),
      fechaSalida: toBogotaDateIso(viaje.fechaHoraSalida),
      horaSalida: formatTimeShort(viaje.fechaHoraSalida),
      precio: String(viaje.precio),
      idBus: viaje.idBus ? String(viaje.idBus) : '',
      idConductor: viaje.idConductor ? String(viaje.idConductor) : '',
      estado: viaje.estado,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveViaje = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isMutating) return;
    setFormError(null);

    if (editingViaje === null) {
      const idRuta = Number(form.idRuta);
      const precio = Number(form.precio);
      if (!Number.isInteger(idRuta) || idRuta <= 0) {
        setFormError({
          message: 'Selecciona una ruta valida para programar el viaje.',
          isConflict: false,
        });
        return;
      }
      if (!form.fechaSalida || !/^\d{2}:\d{2}$/.test(form.horaSalida)) {
        setFormError({
          message: 'Indica fecha y hora de salida validas.',
          isConflict: false,
        });
        return;
      }
      if (!Number.isFinite(precio) || precio <= 0) {
        setFormError({
          message: 'La tarifa debe ser mayor a cero.',
          isConflict: false,
        });
        return;
      }

      const idBusNum = form.idBus ? Number(form.idBus) : null;
      const idConductorNum = form.idConductor ? Number(form.idConductor) : null;
      const fechaHoraSalida = `${form.fechaSalida}T${form.horaSalida}:00-05:00`;

      try {
        await crearViaje.mutateAsync({
          idRuta,
          fechaHoraSalida,
          precio,
          idBus: idBusNum,
          idConductor: idConductorNum,
        });
        setModalOpen(false);
        setPanelFeedback({
          message: 'Viaje programado correctamente en la base de datos.',
          tone: 'success',
        });
      } catch (error) {
        setFormError(
          classifyOperationError(error, 'No pudimos programar el viaje.'),
        );
      }
      return;
    }

    const nextBusId = form.idBus ? Number(form.idBus) : null;
    const nextConductorId = form.idConductor ? Number(form.idConductor) : null;
    const busChanged =
      editingViaje.estado === 'PROGRAMADO' &&
      nextBusId !== null &&
      nextBusId !== (editingViaje.idBus ?? null);
    const conductorChanged =
      editingViaje.estado === 'PROGRAMADO' &&
      nextConductorId !== null &&
      nextConductorId !== (editingViaje.idConductor ?? null);
    const estadoChanged = form.estado !== editingViaje.estado;

    if (!busChanged && !conductorChanged && !estadoChanged) {
      setModalOpen(false);
      return;
    }

    try {
      if (busChanged) {
        await asignarBus.mutateAsync({
          idViaje: editingViaje.idViaje,
          idBus: nextBusId,
        });
      }
      if (conductorChanged) {
        await asignarConductor.mutateAsync({
          idViaje: editingViaje.idViaje,
          idConductor: nextConductorId,
        });
      }
      if (estadoChanged) {
        const accionMap: Partial<Record<EstadoViaje, AccionEstadoViaje>> = {
          EN_CURSO: 'iniciar',
          FINALIZADO: 'finalizar',
          CANCELADO: 'cancelar',
        };
        const accion = accionMap[form.estado];
        if (accion) {
          await cambiarEstado.mutateAsync({
            idViaje: editingViaje.idViaje,
            accion,
          });
        }
      }
      setModalOpen(false);
      setPanelFeedback({
        message: `Viaje #${editingViaje.idViaje} actualizado correctamente.`,
        tone: 'success',
      });
    } catch (error) {
      setFormError(
        classifyOperationError(error, 'No pudimos actualizar el viaje.'),
      );
    }
  };

  const handleCancelViaje = async (idViaje: number) => {
    if (isMutating) return;
    setPanelFeedback(null);
    try {
      await cambiarEstado.mutateAsync({ idViaje, accion: 'cancelar' });
      setConfirmCancelId(null);
      setPanelFeedback({
        message: `Viaje #${idViaje} cancelado correctamente.`,
        tone: 'success',
      });
    } catch (error) {
      setConfirmCancelId(null);
      const parsed = classifyOperationError(
        error,
        'No pudimos cancelar este viaje.',
      );
      setPanelFeedback({
        message: parsed.message,
        tone: parsed.isConflict ? 'warning' : 'danger',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-bold tracking-tight">
            Panel operativo
          </h1>
          <p className="text-sm text-muted-foreground">
            Supervisión de ocupación de flota, programación de viajes y mapa en
            vivo.
          </p>
        </div>

        <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground">
          <Bus className="h-3.5 w-3.5 text-primary dark:text-[#84A98C]" aria-hidden="true" />
          <span className="tabular-nums">
            {viajesLista.length}{' '}
            {viajesLista.length === 1 ? 'viaje registrado' : 'viajes registrados'}
          </span>
        </span>
      </div>

      {/* Navegación por pestañas del panel operativo */}
      <div
        role="tablist"
        aria-label="Módulos del panel operativo"
        className="inline-flex flex-wrap gap-1.5 rounded-full border border-border bg-card/80 p-1"
      >
        {PANEL_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={activeTab === item.id}
            onClick={() => setActiveTab(item.id)}
            className={cn(
              'cursor-pointer rounded-full px-4 py-1.5 text-xs font-medium transition-colors duration-150',
              activeTab === item.id
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-foreground/80 hover:bg-muted hover:text-foreground',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {activeTab === 'rutas' && <RutasAdminTab />}
      {activeTab === 'buses' && <BusesAdminTab />}
      {activeTab === 'conductores' && <ConductoresAdminTab />}

      {activeTab === 'viajes' && (
        <>

      {/* Medidores tipo velocímetro */}
      <div data-tour="panel-metricas" className="grid gap-4 md:grid-cols-3">
        <SpeedometerGauge
          label="Ocupación de flota"
          valueText={`${metricas.ocupacionPct}%`}
          subtitle={`${metricas.ocupadas} de ${metricas.totalCapacidad} sillas vendidas`}
          percent={metricas.ocupacionPct}
          critical={metricas.ocupacionPct >= 88}
          reduceMotion={reduceMotion}
        />
        <SpeedometerGauge
          label="Viajes programados"
          valueText={String(metricas.programadosCount)}
          subtitle={`${metricas.enCursoCount} en curso · ${viajesLista.length} totales`}
          percent={metricas.programadosPct}
          reduceMotion={reduceMotion}
        />
        <SpeedometerGauge
          label="Salidas en cupo crítico"
          valueText={String(metricas.criticosCount)}
          subtitle={`<= 4 sillas libres (${metricas.criticosPct}% de la flota)`}
          percent={Math.max(0, metricas.criticosPct * 2)}
          critical={metricas.criticosCount > 0}
          reduceMotion={reduceMotion}
        />
      </div>

      {/* Tabla de datos CRUD para Viajes */}
      <BentoCard
        data-tour="panel-salidas"
        className="space-y-4 p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="inline-flex items-center gap-2 font-display text-lg font-semibold">
            <Bus
              className="h-4 w-4 text-primary dark:text-[#84A98C]"
              aria-hidden="true"
            />
            <span>Gestión de viajes</span>
          </h2>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="group"
              aria-label="Filtrar salidas por alerta"
              className="flex items-center gap-1.5"
            >
              {(
                [
                  { id: 'TODOS', label: 'Todas' },
                  { id: 'CRITICOS', label: 'Cupo crítico' },
                  { id: 'NORMALES', label: 'Normales' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFiltro(item.id)}
                  className={cn(
                    'cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
                    filtro === item.id
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted/70 text-foreground/85 hover:bg-muted',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <Button
              type="button"
              size="sm"
              onClick={openCreateModal}
              className="border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Nuevo Viaje</span>
            </Button>
          </div>
        </div>

        {panelFeedback && (
          <div
            role={panelFeedback.tone === 'success' ? 'status' : 'alert'}
            className={cn(
              'flex items-center justify-between gap-3 rounded-sm border px-4 py-2.5 text-xs',
              panelFeedback.tone === 'success' &&
                'border-[#84A98C]/40 bg-[#84A98C]/12 text-foreground',
              panelFeedback.tone === 'warning' &&
                'border-[#C5A880]/45 bg-[#C5A880]/15 text-[#856033] dark:text-[#C5A880]',
              panelFeedback.tone === 'danger' &&
                'border-destructive/40 bg-destructive/10 text-destructive',
            )}
          >
            <span>{panelFeedback.message}</span>
            <button
              type="button"
              aria-label="Cerrar aviso"
              onClick={() => setPanelFeedback(null)}
              className="cursor-pointer rounded-full p-0.5 hover:bg-foreground/10"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {isLoading ? (
          <p className="py-6 text-sm text-muted-foreground">
            Cargando programación de flota...
          </p>
        ) : isError ? (
          <EmptyState
            icon={AlertTriangle}
            tone="danger"
            eyebrow="Error de consulta"
            title="No pudimos cargar la flota"
            description="Verifica tu sesion de administrador e intenta consultar nuevamente."
            action={{ label: 'Reintentar', onClick: () => void refetch() }}
            className="border-dashed shadow-none"
          />
        ) : viajesVisibles.length === 0 ? (
          <EmptyState
            icon={Bus}
            title={
              filtro === 'TODOS'
                ? 'Aun no hay viajes registrados'
                : 'Sin salidas para este filtro'
            }
            description={
              filtro === 'TODOS'
                ? 'Programa la primera salida de flota desde el boton Nuevo Viaje.'
                : 'Cambia el filtro de alerta para ver el resto de la programacion.'
            }
            action={
              filtro === 'TODOS'
                ? { label: 'Nuevo Viaje', onClick: openCreateModal }
                : { label: 'Ver todas', onClick: () => setFiltro('TODOS') }
            }
            className="border-dashed shadow-none"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[660px] text-left text-sm">
              <thead>
                <tr className="border-b border-border/50 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  <th className="py-2.5 pr-4">Ruta y unidad</th>
                  <th className="px-3 py-2.5">Salida</th>
                  <th className="px-3 py-2.5">Tarifa</th>
                  <th className="px-3 py-2.5">Cupos</th>
                  <th className="px-3 py-2.5">Estado</th>
                  <th className="py-2.5 pl-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {viajesVisibles.map((viaje) => {
                  const tieneCupos =
                    viaje.cuposDisponibles != null &&
                    viaje.capacidadTotal != null;
                  const libres = viaje.cuposDisponibles ?? 0;
                  const critico = tieneCupos && libres <= 4;
                  const confirming = confirmCancelId === viaje.idViaje;
                  const conductor = viaje.idConductor
                    ? conductoresById.get(viaje.idConductor)
                    : undefined;
                  const conductorLabel = conductor
                    ? `${conductor.nombres} ${conductor.apellidos}`
                    : 'Sin conductor';

                  return (
                    <tr
                      key={viaje.idViaje}
                      className="border-b border-border/50 transition-colors duration-150 hover:bg-white/5"
                    >
                      <td className="py-3 pr-4">
                        <p className="font-display font-semibold text-foreground">
                          {viaje.origen} → {viaje.destino}
                        </p>
                        <p className="tabular-nums text-xs text-muted-foreground">
                          Bus {viaje.placaBus ?? 'Sin asignar'} ·{' '}
                          {conductorLabel}
                        </p>
                      </td>
                      <td className="tabular-nums px-3 py-3 text-foreground/90">
                        <div>{formatTimeShort(viaje.fechaHoraSalida)}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {formatDateBogota(viaje.fechaHoraSalida)}
                        </div>
                      </td>
                      <td className="tabular-nums px-3 py-3 font-medium">
                        ${viaje.precio.toLocaleString('es-CO')}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={cn(
                            'tabular-nums inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium',
                            critico
                              ? 'bg-destructive/15 text-destructive'
                              : 'bg-muted text-foreground/85',
                          )}
                        >
                          {tieneCupos
                            ? libres === 0
                              ? 'Agotado'
                              : `${libres} / ${viaje.capacidadTotal} libres`
                            : 'Sin bus'}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={cn(
                            'inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                            ESTADO_BADGE[viaje.estado],
                          )}
                        >
                          {viaje.estado}
                        </span>
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          {confirming ? (
                            <>
                              <button
                                type="button"
                                disabled={isMutating}
                                onClick={() =>
                                  void handleCancelViaje(viaje.idViaje)
                                }
                                className="cursor-pointer rounded-full bg-destructive px-2.5 py-1 text-xs font-medium text-destructive-foreground transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.96] disabled:opacity-50"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                aria-label="Volver"
                                disabled={isMutating}
                                onClick={() => setConfirmCancelId(null)}
                                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 hover:bg-white/10 hover:text-foreground"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                aria-label={`Editar viaje ${viaje.origen} a ${viaje.destino}`}
                                onClick={() => openEditModal(viaje)}
                                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-white/10 hover:text-foreground active:scale-[0.95]"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              {viaje.estado === 'PROGRAMADO' && (
                                <button
                                  type="button"
                                  aria-label={`Cancelar viaje ${viaje.origen} a ${viaje.destino}`}
                                  title="Cancelar viaje"
                                  onClick={() =>
                                    setConfirmCancelId(viaje.idViaje)
                                  }
                                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-destructive/15 hover:text-destructive active:scale-[0.95]"
                                >
                                  <Ban
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </BentoCard>

      {/* Mapa en vivo de ancho completo */}
      <div data-tour="panel-mapa">
        <FleetGeoMap viajes={viajesLista} reduceMotion={reduceMotion} />
      </div>
        </>
      )}

      {/* Modal de creación / edición de viaje */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {modalOpen && (
              <motion.div
                key="viaje-crud-modal"
                role="dialog"
                aria-modal="true"
                aria-label={
                  editingViaje !== null ? 'Gestionar viaje' : 'Nuevo viaje'
                }
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.18, ease: EASE_OUT }}
                onClick={() => !isMutating && setModalOpen(false)}
                className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
              >
                <motion.div
                  initial={
                    reduceMotion ? false : { opacity: 0, scale: 0.96, y: 8 }
                  }
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={
                    reduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, scale: 0.96, y: 6 }
                  }
                  transition={{
                    duration: reduceMotion ? 0 : 0.22,
                    ease: EASE_OUT,
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-md"
                >
                  <BentoCard className="space-y-4 p-6">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-lg font-semibold">
                        {editingViaje !== null
                          ? `Gestionar viaje #${editingViaje.idViaje}`
                          : 'Nuevo Viaje'}
                      </h3>
                      <button
                        type="button"
                        aria-label="Cerrar modal"
                        disabled={isMutating}
                        onClick={() => setModalOpen(false)}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <form
                      onSubmit={(e) => void handleSaveViaje(e)}
                      className="space-y-3.5"
                    >
                      {editingViaje === null ? (
                        <>
                          <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                            <span>Ruta</span>
                            <select
                              required
                              value={form.idRuta}
                              onChange={(e) => {
                                const idRuta = e.target.value;
                                const ruta = rutas.find(
                                  (r) => String(r.idRuta) === idRuta,
                                );
                                setForm((f) => ({
                                  ...f,
                                  idRuta,
                                  precio: ruta
                                    ? String(ruta.precioBase)
                                    : f.precio,
                                }));
                              }}
                              className="h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <option value="">Selecciona una ruta</option>
                              {rutasActivas.map((ruta) => (
                                <option key={ruta.idRuta} value={ruta.idRuta}>
                                  {ruta.ciudadOrigen.nombre} →{' '}
                                  {ruta.ciudadDestino.nombre}
                                </option>
                              ))}
                            </select>
                          </label>

                          <div className="grid grid-cols-2 gap-3">
                            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                              <span>Fecha de salida</span>
                              <input
                                type="date"
                                required
                                min={getLocalDateIso(0)}
                                value={form.fechaSalida}
                                onChange={(e) =>
                                  setForm((f) => ({
                                    ...f,
                                    fechaSalida: e.target.value,
                                  }))
                                }
                                className="tabular-nums h-9 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              />
                            </label>
                            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                              <span>Hora de salida</span>
                              <input
                                type="time"
                                required
                                value={form.horaSalida}
                                onChange={(e) =>
                                  setForm((f) => ({
                                    ...f,
                                    horaSalida: e.target.value,
                                  }))
                                }
                                className="tabular-nums h-9 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              />
                            </label>
                          </div>

                          <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                            <span>Tarifa (COP)</span>
                            <input
                              type="number"
                              min={1000}
                              step={500}
                              required
                              value={form.precio}
                              onChange={(e) =>
                                setForm((f) => ({
                                  ...f,
                                  precio: e.target.value,
                                }))
                              }
                              className="tabular-nums h-9 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            />
                          </label>
                        </>
                      ) : (
                        <div className="space-y-1 rounded-md border border-border bg-background/50 p-3 text-xs">
                          <p className="font-display text-sm font-semibold text-foreground">
                            {editingViaje.origen} → {editingViaje.destino}
                          </p>
                          <p className="tabular-nums text-muted-foreground">
                            {formatDateBogota(editingViaje.fechaHoraSalida)} ·{' '}
                            {formatTimeShort(editingViaje.fechaHoraSalida)} · $
                            {editingViaje.precio.toLocaleString('es-CO')} COP
                          </p>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-3">
                        <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                          <span>Bus asignado</span>
                          <select
                            disabled={
                              editingViaje !== null &&
                              editingViaje.estado !== 'PROGRAMADO'
                            }
                            value={form.idBus}
                            onChange={(e) =>
                              setForm((f) => ({ ...f, idBus: e.target.value }))
                            }
                            className="h-9 w-full rounded-sm border border-border bg-background/60 px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                          >
                            <option value="">Sin asignar</option>
                            {busesActivos.map((bus) => (
                              <option key={bus.idBus} value={bus.idBus}>
                                {bus.placa} ({bus.capacidad} sillas)
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                          <span>Conductor</span>
                          <select
                            disabled={
                              editingViaje !== null &&
                              editingViaje.estado !== 'PROGRAMADO'
                            }
                            value={form.idConductor}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                idConductor: e.target.value,
                              }))
                            }
                            className="h-9 w-full rounded-sm border border-border bg-background/60 px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                          >
                            <option value="">Sin asignar</option>
                            {conductoresActivos.map((c) => (
                              <option key={c.idConductor} value={c.idConductor}>
                                {c.nombres} {c.apellidos}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      {editingViaje !== null && (
                        <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                          <span>Estado operativo</span>
                          <select
                            disabled={
                              getAllowedStates(editingViaje.estado).length <= 1
                            }
                            value={form.estado}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                estado: e.target.value as EstadoViaje,
                              }))
                            }
                            className="h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                          >
                            {getAllowedStates(editingViaje.estado).map((est) => (
                              <option key={est} value={est}>
                                {est}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}

                      {formError && (
                        <div
                          role="alert"
                          className={cn(
                            'flex items-start gap-2 rounded-sm border px-3 py-2 text-xs',
                            formError.isConflict
                              ? 'border-[#C5A880]/45 bg-[#C5A880]/15 text-[#856033] dark:text-[#C5A880]'
                              : 'border-destructive/40 bg-destructive/10 text-destructive',
                          )}
                        >
                          <AlertTriangle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{formError.message}</span>
                        </div>
                      )}

                      <div className="flex justify-end gap-2 pt-2">
                        <Button
                          type="button"
                          variant="outline"
                          disabled={isMutating}
                          onClick={() => setModalOpen(false)}
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="submit"
                          disabled={isMutating}
                          className="border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
                        >
                          {isMutating
                            ? 'Guardando...'
                            : editingViaje !== null
                              ? 'Guardar cambios'
                              : 'Crear viaje'}
                        </Button>
                      </div>
                    </form>
                  </BentoCard>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}
