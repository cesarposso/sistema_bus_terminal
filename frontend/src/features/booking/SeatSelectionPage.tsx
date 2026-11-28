import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import { SeatMap, type OccupiedSeats } from '@/features/asientos/SeatMap';
import { useViajes } from '@/hooks/useViajes';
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
  const { data: viajes = [] } = useViajes();
  const [selected, setSelected] = useState<number[]>([]);

  const idViaje = searchParams.get('viaje');
  const viaje = viajes.find((v) => String(v.idViaje) === idViaje);
  const price = viaje?.precio ?? FALLBACK_PRICE;
  const total = selected.length * price;
  const isFull = selected.length >= MAX_SEATS;

  const arrival =
    viaje?.duracionMin !== undefined
      ? formatTimeShort(
          new Date(
            new Date(viaje.fechaSalida).getTime() + viaje.duracionMin * 60_000,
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
      initial="hidden"
      animate="visible"
    >
      <motion.div variants={cardVariants}>
        <BentoCard className="p-5 sm:p-8">
          <h1 className="mb-6 font-display text-2xl font-semibold">
            Selección de asientos
          </h1>
          <SeatMap
            occupied={OCCUPIED_MOCK}
            selected={selected}
            locked={isFull}
            onToggle={handleToggle}
          />
        </BentoCard>
      </motion.div>

      <motion.div variants={cardVariants} className="lg:sticky lg:top-24">
      <BentoCard className="space-y-5 p-6">
        <div className="space-y-1">
          <p className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">
            Tu viaje
          </p>
          {viaje ? (
            <>
              <p className="tabular-nums font-display text-lg font-semibold">
                {formatTimeShort(viaje.fechaSalida)}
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

        <dl className="space-y-1 border-t border-border pt-4 text-sm">
          <div className="flex justify-between text-muted-foreground">
            <dt>Precio por silla</dt>
            <dd className="tabular-nums">{formatCop(price)}</dd>
          </div>
          <div className="flex items-baseline justify-between">
            <dt className="font-medium">Total a pagar</dt>
            <dd className="relative tabular-nums font-display text-2xl font-semibold">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={total}
                  className="inline-block"
                  initial={shouldReduceMotion ? false : { opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
                  transition={{ duration: 0.2 }}
                >
                  {formatCop(total)}
                </motion.span>
              </AnimatePresence>
            </dd>
          </div>
        </dl>

        <Button
          size="lg"
          className="w-full"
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
