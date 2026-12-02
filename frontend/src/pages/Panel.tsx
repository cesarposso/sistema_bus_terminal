import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bus,
  Lock,
  MapPin,
  Pencil,
  Plus,
  Radio,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { createPortal } from 'react-dom';

import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import { useViajesAdmin } from '@/hooks/useViajes';
import { formatTimeShort, getLocalDateIso } from '@/lib/date';
import { cn } from '@/lib/utils';
import type { EstadoViaje, Viaje } from '@/types';

type FiltroFlota = 'TODOS' | 'CRITICOS' | 'NORMALES';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

const ESTADOS_VIAJE: readonly EstadoViaje[] = [
  'PROGRAMADO',
  'EN_CURSO',
  'FINALIZADO',
  'CANCELADO',
];

const ESTADO_BADGE: Record<EstadoViaje, string> = {
  PROGRAMADO: 'bg-[#84A98C]/15 text-[#354F52] dark:text-[#84A98C]',
  EN_CURSO: 'bg-[#C5A880]/20 text-[#856033] dark:text-[#C5A880]',
  FINALIZADO: 'bg-muted text-muted-foreground',
  CANCELADO: 'bg-destructive/15 text-destructive',
};

// Eventos de bloqueos WebSocket y alertas simuladas hasta conectar el stream real.
const EVENTOS_WS_MOCK = [
  {
    id: 'ws-1',
    titulo: 'Cupo crítico · Bucaramanga → Bogotá',
    detalle: 'Bus TRN-901 · 2 sillas VIP restantes',
    tiempo: 'Ahora',
    critico: true,
  },
  {
    id: 'ws-2',
    titulo: 'Cupo crítico · Barranquilla → Cartagena',
    detalle: 'Bus WEX-518 · 3 sillas libres',
    tiempo: 'Hace 2m',
    critico: true,
  },
  {
    id: 'ws-3',
    titulo: 'Bloqueo temporal WS · Sillas 12A, 12B',
    detalle: 'TTL 07:40 · Corredor Bogotá → Medellín',
    tiempo: 'Hace 4m',
    critico: false,
  },
  {
    id: 'ws-4',
    titulo: 'Andén 04 habilitado para abordaje',
    detalle: 'Bus WEX-412 · 67% ocupación',
    tiempo: 'Hace 9m',
    critico: false,
  },
] as const;

// Coordenadas esquemáticas (viewBox 0 0 800 320) para el mapa oscuro de corredores.
const CIUDAD_COORDS: Record<string, { x: number; y: number }> = {
  Cartagena: { x: 170, y: 58 },
  Barranquilla: { x: 255, y: 52 },
  Valledupar: { x: 350, y: 78 },
  Montería: { x: 205, y: 122 },
  Bucaramanga: { x: 465, y: 138 },
  Medellín: { x: 300, y: 185 },
  Bogotá: { x: 475, y: 222 },
  Cali: { x: 235, y: 268 },
};

const CORREDORES_MAPA: readonly [string, string][] = [
  ['Barranquilla', 'Cartagena'],
  ['Valledupar', 'Barranquilla'],
  ['Montería', 'Medellín'],
  ['Bucaramanga', 'Bogotá'],
  ['Bogotá', 'Medellín'],
  ['Bogotá', 'Cali'],
];

interface ViajeFormState {
  origen: string;
  destino: string;
  horaSalida: string;
  precio: string;
  placaBus: string;
  cuposDisponibles: string;
  estado: EstadoViaje;
}

const EMPTY_FORM: ViajeFormState = {
  origen: 'Bogotá',
  destino: 'Medellín',
  horaSalida: '09:30',
  precio: '98000',
  placaBus: 'TRP-405',
  cuposDisponibles: '18',
  estado: 'PROGRAMADO',
};

function buildIsoFromTime(hora: string): { salida: string; llegada: string } {
  const hoy = getLocalDateIso(0);
  const safeHora = /^\d{2}:\d{2}$/.test(hora) ? hora : '08:00';
  const salida = `${hoy}T${safeHora}:00-05:00`;
  const ms = new Date(salida).getTime();
  const llegada = Number.isNaN(ms)
    ? salida
    : new Date(ms + 240 * 60_000).toISOString();
  return { salida, llegada };
}

function getMarkerPosition(viaje: Viaje, index: number): { x: number; y: number } {
  const p0 = CIUDAD_COORDS[viaje.origen];
  const p1 = CIUDAD_COORDS[viaje.destino];
  if (p0 && p1) {
    const t = 0.28 + ((index * 0.19) % 0.52);
    return {
      x: p0.x + (p1.x - p0.x) * t,
      y: p0.y + (p1.y - p0.y) * t,
    };
  }
  return {
    x: 160 + ((index * 115) % 520),
    y: 80 + ((index * 58) % 180),
  };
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

function MapPlaceholder({
  viajes,
  reduceMotion,
}: {
  viajes: Viaje[];
  reduceMotion: boolean;
}) {
  const activos = useMemo(
    () => viajes.filter((v) => v.estado !== 'CANCELADO').slice(0, 6),
    [viajes],
  );
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const activeViaje =
    activos.find((v) => v.idViaje === selectedId) ?? activos[0] ?? null;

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
            Corredores activos y unidades en ruta. Selecciona un marcador para
            inspeccionar telemetría.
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

      <div className="relative h-[300px] w-full overflow-hidden rounded-2xl border border-[#84A98C]/20 bg-[#1B252A] sm:h-[340px]">
        {/* Mapa SVG oscuro esquemático de corredores */}
        <svg
          viewBox="0 0 800 320"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
          className="h-full w-full"
        >
          <defs>
            <pattern
              id="panel-fleet-grid"
              width="40"
              height="40"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke="rgba(132, 169, 140, 0.08)"
                strokeWidth="1"
              />
            </pattern>
            <radialGradient id="panel-fleet-glow" cx="50%" cy="50%" r="60%">
              <stop offset="0%" stopColor="rgba(47, 62, 70, 0.55)" />
              <stop offset="100%" stopColor="rgba(20, 29, 34, 0.95)" />
            </radialGradient>
          </defs>

          <rect width="800" height="320" fill="url(#panel-fleet-glow)" />
          <rect width="800" height="320" fill="url(#panel-fleet-grid)" />

          {CORREDORES_MAPA.map(([from, to]) => {
            const a = CIUDAD_COORDS[from];
            const b = CIUDAD_COORDS[to];
            if (!a || !b) return null;
            return (
              <line
                key={`${from}-${to}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke="rgba(132, 169, 140, 0.28)"
                strokeWidth="1.6"
                strokeDasharray="5 6"
              />
            );
          })}

          {Object.entries(CIUDAD_COORDS).map(([ciudad, pos]) => (
            <g key={ciudad} transform={`translate(${pos.x}, ${pos.y})`}>
              <circle r="3.5" fill="#2F3E46" stroke="#84A98C" strokeWidth="1.4" />
              <text
                x="8"
                y="3"
                fill="rgba(202, 210, 197, 0.72)"
                fontSize="11"
                fontFamily="Inter, system-ui, sans-serif"
              >
                {ciudad}
              </text>
            </g>
          ))}
        </svg>

        {/* Marcadores interactivos de buses con pulso en salvia */}
        <div className="pointer-events-none absolute inset-0">
          {activos.map((viaje, idx) => {
            const pos = getMarkerPosition(viaje, idx);
            const critico = (viaje.cuposDisponibles ?? 10) <= 4;
            const isSelected = activeViaje?.idViaje === viaje.idViaje;

            return (
              <button
                key={viaje.idViaje}
                type="button"
                onClick={() => setSelectedId(viaje.idViaje)}
                aria-label={`Bus ${viaje.placaBus ?? viaje.idViaje}: ${viaje.origen} a ${viaje.destino}`}
                style={{
                  left: `${(pos.x / 800) * 100}%`,
                  top: `${(pos.y / 320) * 100}%`,
                }}
                className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#84A98C]"
              >
                <span className="relative flex h-4 w-4 items-center justify-center">
                  {!reduceMotion && (
                    <span
                      className={cn(
                        'motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full opacity-70',
                        critico ? 'bg-destructive' : 'bg-[#84A98C]',
                      )}
                    />
                  )}
                  <span
                    className={cn(
                      'motion-safe:animate-pulse relative inline-flex h-3 w-3 rounded-full border border-white/80 transition-transform duration-150 ease-[var(--ease-out)]',
                      critico ? 'bg-destructive' : 'bg-[#84A98C]',
                      isSelected && 'scale-125 ring-4 ring-[#84A98C]/35',
                    )}
                  />
                </span>
              </button>
            );
          })}
        </div>

        {/* Tarjeta flotante de telemetría de la unidad seleccionada */}
        {activeViaje && (
          <div className="absolute right-3 bottom-3 left-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#84A98C]/25 bg-[#1B252A]/90 px-4 py-3 text-xs text-[#CAD2C5] backdrop-blur-md sm:left-auto sm:min-w-[300px]">
            <div className="space-y-0.5">
              <p className="font-display text-sm font-semibold text-white">
                {activeViaje.origen} → {activeViaje.destino}
              </p>
              <p className="tabular-nums text-[#A6B8AF]">
                Bus {activeViaje.placaBus ?? `ID-${activeViaje.idViaje}`} ·
                Salida {formatTimeShort(activeViaje.fechaHoraSalida)}
              </p>
            </div>
            <div className="text-right">
              <p className="tabular-nums font-semibold text-[#84A98C]">
                {activeViaje.cuposDisponibles ?? 10} sillas libres
              </p>
              <p className="text-[11px] text-[#A6B8AF]">{activeViaje.estado}</p>
            </div>
          </div>
        )}
      </div>
    </BentoCard>
  );
}

export function Panel() {
  const reduceMotion = Boolean(useReducedMotion());
  const { data: viajes = [], isLoading } = useViajesAdmin();
  const [filtro, setFiltro] = useState<FiltroFlota>('TODOS');

  // shortcut: CRUD persiste en estado local hasta conectar mutaciones del backend
  const [addedViajes, setAddedViajes] = useState<Viaje[]>([]);
  const [editedViajes, setEditedViajes] = useState<Record<number, Viaje>>({});
  const [deletedIds, setDeletedIds] = useState<number[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<ViajeFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  const viajesLista = useMemo(() => {
    const deleted = new Set(deletedIds);
    const merged = [...addedViajes, ...viajes]
      .filter((v) => !deleted.has(v.idViaje))
      .map((v) => editedViajes[v.idViaje] ?? v);
    return merged;
  }, [addedViajes, deletedIds, editedViajes, viajes]);

  const metricas = useMemo(() => {
    const totalCapacidad = viajesLista.reduce(
      (acc, v) => acc + (v.capacidadTotal ?? 40),
      0,
    );
    const totalLibres = viajesLista.reduce(
      (acc, v) => acc + (v.cuposDisponibles ?? 10),
      0,
    );
    const ocupadas = Math.max(0, totalCapacidad - totalLibres);
    const ocupacionPct =
      totalCapacidad > 0 ? Math.round((ocupadas / totalCapacidad) * 100) : 0;
    const criticos = viajesLista.filter(
      (v) => (v.cuposDisponibles ?? 10) <= 4,
    );
    const criticosPct =
      viajesLista.length > 0
        ? Math.round((criticos.length / viajesLista.length) * 100)
        : 0;

    return {
      ocupadas,
      totalCapacidad,
      ocupacionPct,
      criticosCount: criticos.length,
      criticosPct,
    };
  }, [viajesLista]);

  const viajesVisibles = useMemo(() => {
    return viajesLista.filter((v) => {
      const esCritico = (v.cuposDisponibles ?? 10) <= 4;
      if (filtro === 'CRITICOS') return esCritico;
      if (filtro === 'NORMALES') return !esCritico;
      return true;
    });
  }, [filtro, viajesLista]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (viaje: Viaje) => {
    setEditingId(viaje.idViaje);
    setForm({
      origen: viaje.origen,
      destino: viaje.destino,
      horaSalida: formatTimeShort(viaje.fechaHoraSalida),
      precio: String(viaje.precio),
      placaBus: viaje.placaBus ?? '',
      cuposDisponibles: String(viaje.cuposDisponibles ?? 10),
      estado: viaje.estado,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveViaje = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const origen = form.origen.trim();
    const destino = form.destino.trim();
    const precio = Number(form.precio);
    const cupos = Number(form.cuposDisponibles);

    if (!origen || !destino || origen.toLowerCase() === destino.toLowerCase()) {
      setFormError('Ingresa un origen y un destino distintos.');
      return;
    }
    if (!Number.isFinite(precio) || precio <= 0) {
      setFormError('La tarifa debe ser mayor a cero.');
      return;
    }
    if (!Number.isInteger(cupos) || cupos < 0 || cupos > 60) {
      setFormError('Los cupos disponibles deben estar entre 0 y 60.');
      return;
    }

    const { salida, llegada } = buildIsoFromTime(form.horaSalida);
    const placaBus = form.placaBus.trim().toUpperCase() || 'TRP-100';

    if (editingId !== null) {
      const base = viajesLista.find((v) => v.idViaje === editingId);
      if (base) {
        const updated: Viaje = {
          ...base,
          origen,
          destino,
          fechaHoraSalida: salida,
          fechaHoraLlegadaEstimada: llegada,
          precio,
          placaBus,
          cuposDisponibles: cupos,
          estado: form.estado,
        };
        setEditedViajes((prev) => ({ ...prev, [editingId]: updated }));
      }
    } else {
      const nextId =
        Math.max(1000, ...viajesLista.map((v) => v.idViaje)) + 1;
      const created: Viaje = {
        idViaje: nextId,
        idRuta: 10,
        idBus: 200 + (nextId % 90),
        idConductor: null,
        idAdminCreador: 1,
        origen,
        destino,
        fechaHoraSalida: salida,
        fechaHoraLlegadaEstimada: llegada,
        precio,
        estado: form.estado,
        placaBus,
        cuposDisponibles: cupos,
        capacidadTotal: 40,
      };
      setAddedViajes((prev) => [created, ...prev]);
    }

    setModalOpen(false);
  };

  const handleDeleteViaje = (idViaje: number) => {
    setDeletedIds((prev) => (prev.includes(idViaje) ? prev : [...prev, idViaje]));
    setConfirmDeleteId(null);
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

        <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-medium text-emerald-900 dark:text-emerald-200">
          <Radio className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Telemetría activa · Demo local</span>
        </span>
      </div>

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
          label="Bloqueos WS activos"
          valueText="14"
          subtitle="Reservas en curso · TTL prom. 06:20"
          percent={35}
          reduceMotion={reduceMotion}
        />
        <SpeedometerGauge
          label="Salidas en cupo crítico"
          valueText={String(metricas.criticosCount)}
          subtitle={`<= 4 sillas libres (${metricas.criticosPct}% de la flota)`}
          percent={Math.max(18, metricas.criticosPct * 2)}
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

        {isLoading ? (
          <p className="py-6 text-sm text-muted-foreground">
            Cargando programación de flota...
          </p>
        ) : viajesVisibles.length === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">
            No hay viajes registrados para este filtro.
          </p>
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
                  const libres = viaje.cuposDisponibles ?? 10;
                  const critico = libres <= 4;
                  const confirming = confirmDeleteId === viaje.idViaje;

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
                          Bus {viaje.placaBus ?? `ID-${viaje.idViaje}`}
                        </p>
                      </td>
                      <td className="tabular-nums px-3 py-3 text-foreground/90">
                        {formatTimeShort(viaje.fechaHoraSalida)}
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
                          {libres} libres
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
                                onClick={() => handleDeleteViaje(viaje.idViaje)}
                                className="cursor-pointer rounded-full bg-destructive px-2.5 py-1 text-xs font-medium text-destructive-foreground transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.96]"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                aria-label="Cancelar eliminación"
                                onClick={() => setConfirmDeleteId(null)}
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
                              <button
                                type="button"
                                aria-label={`Eliminar viaje ${viaje.origen} a ${viaje.destino}`}
                                onClick={() => setConfirmDeleteId(viaje.idViaje)}
                                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-destructive/15 hover:text-destructive active:scale-[0.95]"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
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

      {/* Bloqueos y alertas en vivo */}
      <BentoCard
        data-tour="panel-alertas"
        className="space-y-4 p-5 sm:p-6"
      >
        <h2 className="inline-flex items-center gap-2 font-display text-lg font-semibold">
          <Lock
            className="h-4 w-4 text-primary dark:text-[#84A98C]"
            aria-hidden="true"
          />
          <span>Bloqueos y alertas en vivo</span>
        </h2>

        <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          {EVENTOS_WS_MOCK.map((evento) => (
            <li
              key={evento.id}
              className={cn(
                'rounded-md border p-3.5',
                evento.critico
                  ? 'border-destructive/40 bg-destructive/10'
                  : 'border-border bg-background/50',
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  {evento.critico && (
                    <AlertTriangle
                      className="h-3.5 w-3.5 shrink-0 text-destructive"
                      aria-hidden="true"
                    />
                  )}
                  <span>{evento.titulo}</span>
                </p>
                <span className="tabular-nums shrink-0 text-[11px] text-muted-foreground">
                  {evento.tiempo}
                </span>
              </div>
              <p className="tabular-nums mt-1 text-xs text-muted-foreground">
                {evento.detalle}
              </p>
            </li>
          ))}
        </ul>
      </BentoCard>

      {/* Mapa en vivo de ancho completo */}
      <div data-tour="panel-mapa">
        <MapPlaceholder viajes={viajesLista} reduceMotion={reduceMotion} />
      </div>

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
                  editingId !== null ? 'Editar viaje' : 'Nuevo viaje'
                }
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.18, ease: EASE_OUT }}
                onClick={() => setModalOpen(false)}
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
                        {editingId !== null ? 'Editar viaje' : 'Nuevo Viaje'}
                      </h3>
                      <button
                        type="button"
                        aria-label="Cerrar modal"
                        onClick={() => setModalOpen(false)}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <form onSubmit={handleSaveViaje} className="space-y-3.5">
                      <div className="grid grid-cols-2 gap-3">
                        <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                          <span>Origen</span>
                          <input
                            type="text"
                            required
                            value={form.origen}
                            onChange={(e) =>
                              setForm((f) => ({ ...f, origen: e.target.value }))
                            }
                            className="h-9 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          />
                        </label>
                        <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                          <span>Destino</span>
                          <input
                            type="text"
                            required
                            value={form.destino}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                destino: e.target.value,
                              }))
                            }
                            className="h-9 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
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
                        <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                          <span>Tarifa (COP)</span>
                          <input
                            type="number"
                            min={1000}
                            step={500}
                            required
                            value={form.precio}
                            onChange={(e) =>
                              setForm((f) => ({ ...f, precio: e.target.value }))
                            }
                            className="tabular-nums h-9 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-3 gap-3">
                        <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                          <span>Placa</span>
                          <input
                            type="text"
                            maxLength={10}
                            value={form.placaBus}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                placaBus: e.target.value,
                              }))
                            }
                            className="h-9 w-full rounded-sm border border-border bg-background/60 px-3 text-sm uppercase text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          />
                        </label>
                        <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                          <span>Cupos</span>
                          <input
                            type="number"
                            min={0}
                            max={60}
                            required
                            value={form.cuposDisponibles}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                cuposDisponibles: e.target.value,
                              }))
                            }
                            className="tabular-nums h-9 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          />
                        </label>
                        <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                          <span>Estado</span>
                          <select
                            value={form.estado}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                estado: e.target.value as EstadoViaje,
                              }))
                            }
                            className="h-9 w-full rounded-sm border border-border bg-background/60 px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {ESTADOS_VIAJE.map((est) => (
                              <option key={est} value={est}>
                                {est}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      {formError && (
                        <p
                          role="alert"
                          className="text-xs font-medium text-destructive"
                        >
                          {formError}
                        </p>
                      )}

                      <div className="flex justify-end gap-2 pt-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setModalOpen(false)}
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="submit"
                          className="border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
                        >
                          {editingId !== null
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
