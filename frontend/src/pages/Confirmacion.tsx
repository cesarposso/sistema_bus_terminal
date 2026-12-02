import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Printer,
  QrCode,
  Search,
  Ticket,
  X,
} from 'lucide-react';
import {
  AnimatePresence,
  motion,
  useInView,
  useReducedMotion,
} from 'motion/react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';

import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import { formatDuration, formatTimeShort, getLocalDateIso } from '@/lib/date';
import { printTicketPdf } from '@/lib/printTicket';
import { cn } from '@/lib/utils';
import type { ClaseServicio, Tiquete } from '@/types';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const CARD_OFFSET_PX = 18;
const STAGGER_STEP_S = 0.055;
const MAX_STAGGER_INDEX = 6;

type EstadoTiquete = 'ACTIVO' | 'ABORDADO' | 'CANCELADO';
type FiltroEstado = 'TODOS' | EstadoTiquete;

interface TiqueteVista extends Omit<Tiquete, 'estado'> {
  estado: EstadoTiquete;
  origen: string;
  destino: string;
  fechaSalida: string;
  duracionMin: number;
  silla: string;
  placaBus: string;
  claseServicio: ClaseServicio;
  pasajero: string;
  documento: string;
  anden: string;
  precio: number;
}

const HOY = getLocalDateIso(0);
const MANANA = getLocalDateIso(1);
const AYER = getLocalDateIso(-1);

// Mock temporal hasta conectar el endpoint de tiquetes emitidos.
const TIQUETES_MOCK: readonly TiqueteVista[] = [
  {
    idTiquete: 5001,
    idCompra: 9101,
    idSillaViaje: 310,
    idPasajero: 701,
    codigoQr: 'TP-2612-8492',
    estado: 'ACTIVO',
    origen: 'Bucaramanga',
    destino: 'Bogotá',
    fechaSalida: `${HOY}T21:30:00`,
    duracionMin: 465,
    silla: '12A',
    placaBus: 'TRN-901',
    claseServicio: 'VIP Diamante',
    pasajero: 'Laura Mendoza',
    documento: 'CC 1.098.742.310',
    anden: 'Andén 04',
    precio: 128000,
  },
  {
    idTiquete: 5002,
    idCompra: 9102,
    idSillaViaje: 418,
    idPasajero: 701,
    codigoQr: 'TP-2612-7315',
    estado: 'ACTIVO',
    origen: 'Barranquilla',
    destino: 'Cartagena',
    fechaSalida: `${MANANA}T06:30:00`,
    duracionMin: 135,
    silla: '08B',
    placaBus: 'WEX-412',
    claseServicio: 'Clásico',
    pasajero: 'Laura Mendoza',
    documento: 'CC 1.098.742.310',
    anden: 'Andén 02',
    precio: 38000,
  },
  {
    idTiquete: 5003,
    idCompra: 9044,
    idSillaViaje: 205,
    idPasajero: 701,
    codigoQr: 'TP-2611-4108',
    estado: 'ABORDADO',
    origen: 'Bucaramanga',
    destino: 'Bogotá',
    fechaSalida: `${AYER}T07:45:00`,
    duracionMin: 480,
    silla: '05A',
    placaBus: 'TRN-804',
    claseServicio: 'Preferencial',
    pasajero: 'Laura Mendoza',
    documento: 'CC 1.098.742.310',
    anden: 'Andén 07',
    precio: 92000,
  },
  {
    idTiquete: 5004,
    idCompra: 9012,
    idSillaViaje: 119,
    idPasajero: 701,
    codigoQr: 'TP-2611-2904',
    estado: 'CANCELADO',
    origen: 'Montería',
    destino: 'Medellín',
    fechaSalida: `${AYER}T13:20:00`,
    duracionMin: 420,
    silla: '14C',
    placaBus: 'TRN-612',
    claseServicio: 'Preferencial',
    pasajero: 'Laura Mendoza',
    documento: 'CC 1.098.742.310',
    anden: 'Andén 01',
    precio: 108000,
  },
];

const FILTROS_ESTADO: { id: FiltroEstado; label: string }[] = [
  { id: 'TODOS', label: 'Todos' },
  { id: 'ACTIVO', label: 'Activos' },
  { id: 'ABORDADO', label: 'Abordados' },
  { id: 'CANCELADO', label: 'Cancelados' },
];

const ESTADO_STYLE: Record<
  EstadoTiquete,
  { label: string; badge: string; dot: string }
> = {
  ACTIVO: {
    label: 'Activo',
    badge:
      'border-emerald-500/45 bg-emerald-500/20 text-emerald-900 dark:bg-emerald-500/25 dark:text-emerald-200',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
  },
  ABORDADO: {
    label: 'Abordado',
    badge:
      'border-sky-500/45 bg-sky-500/20 text-sky-900 dark:bg-sky-500/25 dark:text-sky-200',
    dot: 'bg-sky-500 dark:bg-sky-400',
  },
  CANCELADO: {
    label: 'Cancelado',
    badge:
      'border-rose-500/50 bg-rose-500/20 text-rose-900 dark:bg-rose-500/25 dark:text-rose-200',
    dot: 'bg-rose-500 dark:bg-rose-400',
  },
};

function getArrivalTimeShort(isoDate: string, durationMin: number): string {
  const start = new Date(isoDate).getTime();
  if (Number.isNaN(start)) return '--:--';
  return formatTimeShort(new Date(start + durationMin * 60_000).toISOString());
}

function formatDateShort(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatCop(value: number): string {
  return `$${value.toLocaleString('es-CO')} COP`;
}

function PaseAbordajeCard({
  tiquete,
  onClose,
}: {
  tiquete: TiqueteVista;
  onClose?: () => void;
}) {
  const estadoStyle = ESTADO_STYLE[tiquete.estado];

  return (
    <BentoCard className="space-y-5 p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <p className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">
              Pase de abordaje
            </p>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                estadoStyle.badge,
              )}
            >
              <span
                className={cn('h-1.5 w-1.5 rounded-full', estadoStyle.dot)}
                aria-hidden="true"
              />
              {estadoStyle.label}
            </span>
          </div>
          <h2 className="font-display text-lg font-semibold">
            {tiquete.origen} → {tiquete.destino}
          </h2>
        </div>

        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle del tiquete"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-background/70 text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-muted active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary dark:text-secondary">
            <Ticket className="h-4 w-4" aria-hidden="true" />
          </span>
        )}
      </div>

      {/* Espacio reservado para código QR */}
      <div className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border bg-background/50 p-6 text-center">
        <QrCode className="h-24 w-24 text-foreground/85" aria-hidden="true" />
        <p className="tabular-nums font-display text-sm font-semibold tracking-wider">
          {tiquete.codigoQr}
        </p>
        <p className="text-xs text-muted-foreground">
          Presenta este código al abordar en {tiquete.anden}
        </p>
      </div>

      <dl className="space-y-2.5 border-t border-border pt-4 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Pasajero</dt>
          <dd className="text-right font-medium">{tiquete.pasajero}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Documento</dt>
          <dd className="tabular-nums text-right">{tiquete.documento}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Salida</dt>
          <dd className="tabular-nums text-right">
            {formatDateShort(tiquete.fechaSalida)} ·{' '}
            {formatTimeShort(tiquete.fechaSalida)}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Bus y silla</dt>
          <dd className="tabular-nums text-right">
            {tiquete.placaBus} · Silla {tiquete.silla}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t border-border pt-3">
          <dt className="font-medium">Total pagado</dt>
          <dd className="tabular-nums font-display text-xl font-semibold">
            {formatCop(tiquete.precio)}
          </dd>
        </div>
      </dl>

      <div className="flex flex-col gap-2 pt-1">
        <Button
          type="button"
          className="w-full border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
          onClick={() => printTicketPdf(tiquete)}
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          <span>Descargar / Imprimir PDF</span>
        </Button>
        <Link to="/buscar" onClick={onClose} className="w-full">
          <Button variant="outline" className="w-full">
            <span>Comprar otro viaje</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </Link>
      </div>
    </BentoCard>
  );
}

function TiqueteCardItem({
  tiquete,
  index,
  isSelected,
  reduceMotion,
  onSelect,
}: {
  tiquete: TiqueteVista;
  index: number;
  isSelected: boolean;
  reduceMotion: boolean;
  onSelect: (idTiquete: number) => void;
}) {
  const itemRef = useRef<HTMLLIElement | null>(null);
  // Observa el <li> sin transform para que IntersectionObserver dispare una sola vez con fiabilidad.
  const isInView = useInView(itemRef, { once: true, amount: 0.15 });
  const estadoStyle = ESTADO_STYLE[tiquete.estado];
  const offsetX = index % 2 === 0 ? -CARD_OFFSET_PX : CARD_OFFSET_PX;

  return (
    <li ref={itemRef}>
      <motion.div
        initial={
          reduceMotion
            ? { opacity: 0 }
            : { opacity: 0, x: offsetX, scale: 0.97 }
        }
        animate={
          isInView
            ? { opacity: 1, x: 0, scale: 1 }
            : reduceMotion
              ? { opacity: 0 }
              : { opacity: 0, x: offsetX, scale: 0.97 }
        }
        transition={
          reduceMotion
            ? { duration: 0.14, ease: EASE_OUT }
            : {
                duration: 0.26,
                delay: Math.min(index, MAX_STAGGER_INDEX) * STAGGER_STEP_S,
                ease: EASE_OUT,
              }
        }
      >
        <button
          type="button"
          aria-pressed={isSelected}
          onClick={() => onSelect(tiquete.idTiquete)}
          className="block w-full cursor-pointer touch-manipulation select-none rounded-[28px] text-left transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <BentoCard
            className={cn(
              'interactive-hover grid items-center gap-5 p-6 transition-[border-color,box-shadow] duration-150 ease-[var(--ease-out)] sm:grid-cols-[1.15fr_1fr_auto]',
              isSelected && 'lg:border-primary lg:ring-1 lg:ring-primary/40',
            )}
          >
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                    estadoStyle.badge,
                  )}
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      estadoStyle.dot,
                    )}
                    aria-hidden="true"
                  />
                  {estadoStyle.label}
                </span>
                <span className="rounded-full bg-secondary/25 px-2.5 py-0.5 text-xs font-medium text-foreground">
                  {tiquete.claseServicio}
                </span>
                <span className="tabular-nums text-xs text-muted-foreground">
                  Silla {tiquete.silla}
                </span>
              </div>

              <h2 className="font-display text-xl font-semibold">
                {tiquete.origen} → {tiquete.destino}
              </h2>

              <p className="tabular-nums text-xs text-muted-foreground">
                {formatDateShort(tiquete.fechaSalida)} · Código{' '}
                {tiquete.codigoQr}
              </p>
            </div>

            <div className="flex items-center gap-4 border-y border-border py-3 sm:border-y-0 sm:border-x sm:px-5 sm:py-0">
              <div>
                <p className="tabular-nums text-lg font-semibold">
                  {formatTimeShort(tiquete.fechaSalida)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {tiquete.origen}
                </p>
              </div>

              <div className="flex flex-1 flex-col items-center gap-1 text-xs text-muted-foreground">
                <span className="tabular-nums inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {formatDuration(tiquete.duracionMin)}
                </span>
                <span className="h-px w-full bg-border" />
              </div>

              <div className="text-right">
                <p className="tabular-nums text-lg font-semibold">
                  {getArrivalTimeShort(
                    tiquete.fechaSalida,
                    tiquete.duracionMin,
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {tiquete.destino}
                </p>
              </div>
            </div>

            <div className="flex items-baseline justify-between gap-2 sm:flex-col sm:items-end sm:text-right">
              <p className="tabular-nums font-display text-xl font-bold">
                ${tiquete.precio.toLocaleString('es-CO')}
              </p>
              <p className="text-xs text-muted-foreground">
                <span className="lg:hidden">COP · Toca para ver</span>
                <span className="hidden lg:inline">
                  COP · {isSelected ? 'En pantalla' : 'Ver pase'}
                </span>
              </p>
            </div>
          </BentoCard>
        </button>
      </motion.div>
    </li>
  );
}

export function Confirmacion() {
  const reduceMotion = Boolean(useReducedMotion());
  const [query, setQuery] = useState('');
  const [estado, setEstado] = useState<FiltroEstado>('TODOS');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  const closeDetail = () => {
    setMobileOpen(false);
    setSelectedId(null);
  };

  useEffect(() => {
    if (selectedId === null && !mobileOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        setSelectedId(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, selectedId]);

  useEffect(() => {
    if (!mobileOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    const handleDesktopChange = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileOpen(false);
    };

    mediaQuery.addEventListener('change', handleDesktopChange);
    return () => {
      document.body.style.overflow = prevOverflow;
      mediaQuery.removeEventListener('change', handleDesktopChange);
    };
  }, [mobileOpen]);

  const handleSelectTicket = (idTiquete: number) => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(min-width: 1024px)').matches
    ) {
      setSelectedId((prev) => (prev === idTiquete ? null : idTiquete));
      return;
    }
    setSelectedId(idTiquete);
    setMobileOpen(true);
  };

  const tiquetesFiltrados = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TIQUETES_MOCK.filter((tiquete) => {
      if (estado !== 'TODOS' && tiquete.estado !== estado) return false;
      if (!q) return true;
      return (
        tiquete.codigoQr.toLowerCase().includes(q) ||
        tiquete.origen.toLowerCase().includes(q) ||
        tiquete.destino.toLowerCase().includes(q) ||
        tiquete.pasajero.toLowerCase().includes(q)
      );
    });
  }, [estado, query]);

  const tiqueteActivo =
    selectedId === null
      ? null
      : (tiquetesFiltrados.find((t) => t.idTiquete === selectedId) ?? null);

  const handleClearFilters = () => {
    setQuery('');
    setEstado('TODOS');
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-3xl font-bold tracking-tight">
          Mis tiquetes
        </h1>
        <p className="text-sm text-muted-foreground">
          Consulta tus pasajes emitidos, código QR de embarque y detalles de
          cada salida.
        </p>
      </div>

      {/* Barra Bento de búsqueda y filtros */}
      <BentoCard
        data-tour="tiquetes-filtros"
        className="flex flex-wrap items-center justify-between gap-4 p-4 sm:px-6"
      >
        <label
          htmlFor="buscar-tiquete"
          className="relative flex min-w-[220px] flex-1 items-center sm:max-w-xs"
        >
          <Search
            className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id="buscar-tiquete"
            name="buscar-tiquete"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por código, ruta o pasajero"
            className="h-9 w-full rounded-sm border border-border bg-background/60 pr-3 pl-9 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </label>

        <div
          role="group"
          aria-label="Filtrar tiquetes por estado"
          className="flex flex-wrap items-center gap-1.5"
        >
          {FILTROS_ESTADO.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setEstado(item.id)}
              className={cn(
                'cursor-pointer touch-manipulation rounded-full px-3 py-1 text-xs font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
                estado === item.id
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted/70 text-foreground/85 hover:bg-muted',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </BentoCard>

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="tabular-nums">
          {tiquetesFiltrados.length}{' '}
          {tiquetesFiltrados.length === 1
            ? 'tiquete encontrado'
            : 'tiquetes encontrados'}
        </span>
        {(query || estado !== 'TODOS') && (
          <button
            type="button"
            onClick={handleClearFilters}
            className="cursor-pointer font-medium text-foreground underline-offset-4 hover:underline dark:text-secondary"
          >
            Limpiar filtros
          </button>
        )}
      </div>

      {tiquetesFiltrados.length === 0 ? (
        <BentoCard className="flex flex-col items-start justify-between gap-4 p-8 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold">
              Sin tiquetes con esos filtros
            </h2>
            <p className="text-sm text-muted-foreground">
              Prueba otro código o limpia los filtros para ver todos tus
              tiquetes emitidos.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={handleClearFilters}>
              Mostrar todos
            </Button>
            <Link to="/buscar">
              <Button className="border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]">
                <span>Buscar rutas</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Link>
          </div>
        </BentoCard>
      ) : (
        <div
          className={cn(
            'grid lg:items-start lg:transition-[grid-template-columns,gap] lg:duration-[280ms] lg:ease-[var(--ease-out)]',
            tiqueteActivo
              ? 'lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-6'
              : 'lg:grid-cols-[minmax(0,1fr)_0px] lg:gap-0',
          )}
        >
          {/* Lista de tiquetes */}
          <ul
            data-tour="tiquetes-lista"
            className="min-w-0 space-y-4 overflow-x-clip"
          >
            {tiquetesFiltrados.map((tiquete, index) => (
              <TiqueteCardItem
                key={tiquete.idTiquete}
                tiquete={tiquete}
                index={index}
                isSelected={tiqueteActivo?.idTiquete === tiquete.idTiquete}
                reduceMotion={reduceMotion}
                onSelect={handleSelectTicket}
              />
            ))}
          </ul>

          {/* Panel lateral solo en escritorio; en móvil se abre al tocar el tiquete */}
          <div
            aria-hidden={!tiqueteActivo}
            className={cn(
              'hidden min-w-0 overflow-x-clip lg:sticky lg:top-24 lg:block',
              !tiqueteActivo && 'pointer-events-none',
            )}
          >
            <div className="w-[380px]">
              <AnimatePresence mode="wait">
                {tiqueteActivo && (
                  <motion.div
                    key={tiqueteActivo.idTiquete}
                    data-tour="tiquetes-detalle"
                    initial={
                      reduceMotion
                        ? { opacity: 0 }
                        : { opacity: 0, x: 24, scale: 0.97 }
                    }
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={
                      reduceMotion
                        ? { opacity: 0 }
                        : { opacity: 0, x: 20, scale: 0.97 }
                    }
                    transition={{
                      duration: reduceMotion ? 0.12 : 0.22,
                      ease: EASE_OUT,
                    }}
                  >
                    <PaseAbordajeCard
                      tiquete={tiqueteActivo}
                      onClose={() => setSelectedId(null)}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      )}

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {mobileOpen && tiqueteActivo && (
              <motion.div
                key="mobile-ticket-dialog"
                role="dialog"
                aria-modal="true"
                aria-label={`Pase de abordaje ${tiqueteActivo.codigoQr}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.18, ease: EASE_OUT }}
                onClick={closeDetail}
                className="fixed inset-0 z-[60] flex items-end justify-center bg-black/55 p-3 backdrop-blur-sm sm:items-center sm:p-6 lg:hidden"
              >
                <motion.div
                  data-tour="tiquetes-detalle"
                  initial={
                    reduceMotion ? false : { opacity: 0, y: 18, scale: 0.96 }
                  }
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={
                    reduceMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.96 }
                  }
                  transition={{ duration: reduceMotion ? 0 : 0.22, ease: EASE_OUT }}
                  onClick={(event) => event.stopPropagation()}
                  className="max-h-[88svh] w-full max-w-md overflow-y-auto rounded-[28px]"
                >
                  <PaseAbordajeCard
                    tiquete={tiqueteActivo}
                    onClose={closeDetail}
                  />
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}
