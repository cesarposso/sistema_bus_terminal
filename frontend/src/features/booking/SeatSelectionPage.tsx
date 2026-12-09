import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Bus, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import { EmptyState } from '@/components/shared/EmptyState';
import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import { SeatMap, type OccupiedSeats } from '@/features/asientos/SeatMap';
import { useMapaSillas } from '@/hooks/useVentas';
import { useViaje } from '@/hooks/useViajes';
import { formatTimeShort } from '@/lib/date';

const MAX_SEATS = 5; // RN-01

const formatCop = (value: number) => `$${value.toLocaleString('es-CO')}`;
const EASE_OUT = [0.22, 1, 0.36, 1] as const;

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

function DigitTicker({
  digit,
  reduceMotion,
}: {
  digit: number;
  reduceMotion: boolean;
}) {
  return (
    <span className="relative inline-block h-8 overflow-hidden leading-8">
      <motion.div
        className="flex flex-col"
        initial={false}
        animate={{ y: `-${digit * 10}%` }}
        transition={
          reduceMotion
            ? { duration: 0 }
            : { type: 'spring', stiffness: 180, damping: 18 }
        }
      >
        {DIGITS.map((num) => (
          <div
            key={num}
            className="flex h-8 shrink-0 items-center justify-center leading-8"
          >
            {num}
          </div>
        ))}
      </motion.div>
    </span>
  );
}

function RollingPrice({ value }: { value: number }) {
  const shouldReduceMotion = useReducedMotion();
  const reduceMotion = Boolean(shouldReduceMotion);
  const formatted = formatCop(value);
  const chars = formatted.split('');

  return (
    <>
      <span className="sr-only">{formatted}</span>
      <span
        aria-hidden="true"
        className="flex h-8 items-center overflow-hidden leading-8 tabular-nums"
      >
        {chars.map((char, index) => {
          const posKey = chars.length - 1 - index;
          if (/^\d$/.test(char)) {
            return (
              <DigitTicker
                key={`digit-${posKey}`}
                digit={Number.parseInt(char, 10)}
                reduceMotion={reduceMotion}
              />
            );
          }

          return (
            <span
              key={`sep-${posKey}-${char}`}
              className="flex h-8 items-center whitespace-pre leading-8"
            >
              {char}
            </span>
          );
        })}
      </span>
    </>
  );
}

const pageVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.05 } },
};

const cardVariants = {
  hidden: { opacity: 0, y: 8 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.28, ease: EASE_OUT },
  },
};

export function SeatSelectionPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const shouldReduceMotion = useReducedMotion();
  const [searchParams] = useSearchParams();
  const [selected, setSelected] = useState<number[]>([]);
  const [conflictAlert, setConflictAlert] = useState<string | null>(
    () =>
      (location.state as { conflictMessage?: string } | null)
        ?.conflictMessage ?? null,
  );

  const idViaje = searchParams.get('viaje');
  const parsedId = idViaje ? Number(idViaje) : NaN;
  const idViajeNum =
    Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null;
  const {
    data: viaje,
    isLoading: loadingViaje,
    isError: errorViaje,
    refetch: refetchViaje,
  } = useViaje(idViajeNum);
  const {
    data: sillasMapa = [],
    isLoading: loadingSillas,
    isError: errorSillas,
    error: sillasErr,
    refetch: refetchSillas,
  } = useMapaSillas(idViajeNum);

  const occupied = useMemo<OccupiedSeats>(() => {
    const map: OccupiedSeats = {};
    for (const s of sillasMapa) {
      if (s.estado === 'VENDIDA') map[s.numero] = 'vendida';
      else if (s.estado === 'RESERVADA') map[s.numero] = 'reservada';
      else if (s.estado === 'BLOQUEADA') map[s.numero] = 'ocupada';
    }
    return map;
  }, [sillasMapa]);

  const availableSeats = useMemo(() => {
    if (sillasMapa.length > 0) {
      return sillasMapa.filter((s) => s.estado === 'DISPONIBLE').length;
    }
    return viaje?.cuposDisponibles ?? undefined;
  }, [sillasMapa, viaje?.cuposDisponibles]);

  const price = viaje?.precio ?? 0;
  const total = selected.length * price;
  const isFull = selected.length >= MAX_SEATS;

  const arrival = viaje?.fechaHoraLlegadaEstimada
    ? formatTimeShort(viaje.fechaHoraLlegadaEstimada)
    : viaje?.duracionMin !== undefined
      ? formatTimeShort(
          new Date(
            new Date(viaje.fechaHoraSalida).getTime() +
              viaje.duracionMin * 60_000,
          ).toISOString(),
        )
      : null;

  const handleToggle = (seat: number) => {
    if (occupied[seat]) return;
    if (conflictAlert) setConflictAlert(null);
    setSelected((prev) => {
      if (prev.includes(seat)) return prev.filter((n) => n !== seat);
      if (prev.length >= MAX_SEATS) return prev;
      return [...prev, seat].sort((a, b) => a - b);
    });
  };

  const handleContinue = () => {
    if (!idViajeNum || selected.length === 0) return;
    const params = new URLSearchParams({
      viaje: String(idViajeNum),
      sillas: selected.join(','),
    });
    navigate(`/compra?${params.toString()}`);
  };

  if (!idViajeNum) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          icon={Bus}
          title="Selecciona un viaje primero"
          description="Elige una salida disponible del catálogo antes de seleccionar tus sillas."
          action={{ label: 'Ver horarios disponibles', to: '/buscar' }}
        />
      </div>
    );
  }

  if (loadingViaje || loadingSillas) {
    return (
      <BentoCard className="p-8 text-sm text-muted-foreground">
        Cargando disponibilidad de sillas...
      </BentoCard>
    );
  }

  if (errorViaje || !viaje || errorSillas || sillasMapa.length === 0) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          icon={AlertTriangle}
          tone="danger"
          eyebrow="Viaje no disponible"
          title="No pudimos cargar esta salida"
          description={
            errorSillas && sillasErr instanceof Error
              ? sillasErr.message
              : 'El viaje solicitado no existe, no tiene bus asignado o ya no está disponible para la venta.'
          }
          action={{ label: 'Explorar horarios', to: '/buscar' }}
          secondaryAction={{
            label: 'Reintentar',
            onClick: () => {
              void refetchViaje();
              void refetchSillas();
            },
          }}
        />
      </div>
    );
  }

  return (
    <motion.div
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start"
      variants={pageVariants}
      initial={shouldReduceMotion ? false : 'hidden'}
      animate="visible"
    >
      <motion.div variants={cardVariants}>
        <BentoCard data-tour="asientos-mapa" className="p-6">
          <h1 className="mb-6 font-display text-2xl font-medium">
            Selección de asientos
          </h1>
          {conflictAlert && (
            <div
              role="alert"
              className="mb-5 flex items-start justify-between gap-3 rounded-sm border border-warning/35 bg-warning/10 px-4 py-3 text-xs text-warning"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <span>{conflictAlert}</span>
              </div>
              <button
                type="button"
                aria-label="Cerrar aviso"
                onClick={() => setConflictAlert(null)}
                className="cursor-pointer rounded-sm p-0.5 hover:bg-foreground/10"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>
          )}
          <SeatMap
            occupied={occupied}
            selected={selected}
            locked={isFull}
            totalSeats={
              sillasMapa.length > 0
                ? sillasMapa.length
                : (viaje.capacidadTotal ?? undefined)
            }
            availableSeats={availableSeats}
            onToggle={handleToggle}
          />
        </BentoCard>
      </motion.div>

      <motion.div variants={cardVariants} className="lg:sticky lg:top-24">
      <BentoCard data-tour="asientos-resumen" className="space-y-5 p-6">
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">
            Tu viaje
          </p>
          <p className="tabular-nums font-display text-lg font-medium">
            {formatTimeShort(viaje.fechaHoraSalida)}
            {arrival && ` → ${arrival}`}
          </p>
          <p className="text-sm text-muted-foreground">
            {viaje.origen} a {viaje.destino}
          </p>
        </div>

        <div className="space-y-2 border-t border-border pt-4">
          <p
            aria-live="polite"
            className="tabular-nums text-sm font-medium"
          >
            {selected.length} / {MAX_SEATS} sillas seleccionadas
          </p>
          {selected.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Toca una silla disponible para añadirla.
            </p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {selected.map((seat) => (
                <li
                  key={seat}
                  className="tabular-nums rounded-sm bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary dark:text-secondary"
                >
                  Asiento {seat}
                </li>
              ))}
            </ul>
          )}
          {isFull && (
            <p className="text-xs text-muted-foreground">
              Alcanzaste el máximo de {MAX_SEATS} sillas por compra.
            </p>
          )}
        </div>

        <dl className="space-y-1 border-t border-border pt-4 text-sm">
          <div className="flex justify-between text-muted-foreground">
            <dt>Precio por silla</dt>
            <dd className="tabular-nums">{formatCop(price)}</dd>
          </div>
          <div className="flex items-baseline justify-between">
            <dt className="font-medium">Total a pagar</dt>
            <dd className="font-display text-2xl font-medium">
              <RollingPrice value={total} />
            </dd>
          </div>
        </dl>

        <Button
          data-tour="asientos-continuar"
          size="lg"
          variant={selected.length === 0 ? 'outline' : 'default'}
          className={
            selected.length > 0
              ? 'w-full border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]'
              : 'w-full'
          }
          disabled={selected.length === 0}
          onClick={handleContinue}
        >
          <span>
            {selected.length === 0
              ? 'Selecciona una silla'
              : `Continuar con ${selected.length} ${selected.length === 1 ? 'silla' : 'sillas'}`}
          </span>
          <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        </Button>
      </BentoCard>
      </motion.div>
    </motion.div>
  );
}
