import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import { SeatMap, type OccupiedSeats } from '@/features/asientos/SeatMap';
import { useViaje } from '@/hooks/useViajes';
import { formatTimeShort } from '@/lib/date';

const MAX_SEATS = 5; // RN-01
const FALLBACK_PRICE = 65_000;

// Mock: sillas ya vendidas/reservadas hasta conectar el endpoint de sillas.
const OCCUPIED_MOCK: OccupiedSeats = {
  3: 'vendida',
  4: 'vendida',
  6: 'reservada',
  9: 'vendida',
  14: 'vendida',
  15: 'vendida',
  18: 'reservada',
  22: 'vendida',
  25: 'reservada',
  27: 'vendida',
  31: 'vendida',
};

const formatCop = (value: number) => `$${value.toLocaleString('es-CO')} COP`;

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
            : { type: 'spring', stiffness: 120, damping: 14, mass: 1 }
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
  visible: { transition: { staggerChildren: 0.15 } },
};

const cardVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.6, ease: [0.23, 1, 0.32, 1] as const },
  },
};

export function SeatSelectionPage() {
  const navigate = useNavigate();
  const shouldReduceMotion = useReducedMotion();
  const [searchParams] = useSearchParams();
  const [selected, setSelected] = useState<number[]>([]);

  const idViaje = searchParams.get('viaje');
  const parsedId = idViaje ? Number(idViaje) : NaN;
  const idViajeNum =
    Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null;
  const { data: viaje } = useViaje(idViajeNum);
  const price = viaje?.precio ?? FALLBACK_PRICE;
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
    if (OCCUPIED_MOCK[seat]) return;
    setSelected((prev) => {
      if (prev.includes(seat)) return prev.filter((n) => n !== seat);
      if (prev.length >= MAX_SEATS) return prev;
      return [...prev, seat].sort((a, b) => a - b);
    });
  };

  const handleContinue = () => {
    const params = new URLSearchParams({ sillas: selected.join(',') });
    if (idViaje) params.set('viaje', idViaje);
    navigate(`/compra?${params.toString()}`);
  };

  return (
    <motion.div
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start"
      variants={pageVariants}
      initial={shouldReduceMotion ? false : 'hidden'}
      animate="visible"
    >
      <motion.div variants={cardVariants}>
        <BentoCard data-tour="asientos-mapa" className="p-5 sm:p-8">
          <h1 className="mb-6 font-display text-2xl font-semibold">
            Selección de asientos
          </h1>
          <SeatMap
            occupied={OCCUPIED_MOCK}
            selected={selected}
            locked={isFull}
            availableSeats={viaje?.cuposDisponibles}
            onToggle={handleToggle}
          />
        </BentoCard>
      </motion.div>

      <motion.div variants={cardVariants} className="lg:sticky lg:top-24">
      <BentoCard data-tour="asientos-resumen" className="space-y-5 p-6">
        <div className="space-y-1">
          <p className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">
            Tu viaje
          </p>
          {viaje ? (
            <>
              <p className="tabular-nums font-display text-lg font-semibold">
                {formatTimeShort(viaje.fechaHoraSalida)}
                {arrival && ` → ${arrival}`}
              </p>
              <p className="text-sm text-muted-foreground">
                {viaje.origen} a {viaje.destino}
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Viaje no seleccionado · tarifa base {formatCop(FALLBACK_PRICE)}
            </p>
          )}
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
                  className="tabular-nums rounded-full bg-primary/15 px-3 py-1 text-xs font-medium"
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

        <motion.div
          initial={
            shouldReduceMotion
              ? { opacity: 0 }
              : { opacity: 0, y: 10, scale: 0.96 }
          }
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={
            shouldReduceMotion
              ? { duration: 0.14 }
              : { type: 'spring', duration: 0.5, bounce: 0.28, delay: 0.2 }
          }
          className="inline-flex w-fit items-center gap-2 rounded-full border border-[#84A98C]/35 bg-[#84A98C]/10 px-3 py-1.5 text-xs font-medium text-foreground"
        >
          <span className="relative flex h-2 w-2 items-center justify-center">
            {!shouldReduceMotion && (
              <span className="motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full bg-[#84A98C] opacity-75" />
            )}
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#84A98C]" />
          </span>
          <span>3 personas están mirando este viaje</span>
        </motion.div>

        <dl className="space-y-1 border-t border-border pt-4 text-sm">
          <div className="flex justify-between text-muted-foreground">
            <dt>Precio por silla</dt>
            <dd className="tabular-nums">{formatCop(price)}</dd>
          </div>
          <div className="flex items-baseline justify-between">
            <dt className="font-medium">Total a pagar</dt>
            <dd className="font-display text-2xl font-semibold">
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
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </BentoCard>
      </motion.div>
    </motion.div>
  );
}
