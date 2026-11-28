import { Fragment } from 'react';
import { motion, useReducedMotion } from 'motion/react';

import { cn } from '@/lib/utils';

export type SeatStatus = 'disponible' | 'vendida' | 'reservada' | 'seleccionada';
export type OccupiedSeats = Record<number, 'vendida' | 'reservada'>;

const TOTAL_SEATS = 40;

const gridVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.02 } },
};

const seatVariants = {
  hidden: { opacity: 0, scale: 0.8 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: { type: 'spring' as const, stiffness: 300, damping: 20 },
  },
};

const ROWS = Array.from({ length: TOTAL_SEATS / 4 }, (_, rowIndex) => {
  const base = rowIndex * 4;
  return [base + 1, base + 2, base + 3, base + 4];
});

function OccupiedPersonIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={cn('h-5 w-5', className)}
    >
      <path d="M5 17c0-3.2 3.1-5.2 7-5.2s7 2 7 5.2v1.2a1.3 1.3 0 0 1-1.3 1.3H6.3A1.3 1.3 0 0 1 5 18.2V17Z" />
      <circle cx="12" cy="8.2" r="3.4" />
    </svg>
  );
}

function SteeringWheelIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      aria-hidden="true"
      className="h-5 w-5"
    >
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="2" />
      <path d="M4 12h6M14 12h6M12 14v6" />
    </svg>
  );
}

interface SeatProps {
  number: number;
  status: SeatStatus;
  /** Cupo de 5 sillas lleno: las disponibles se bloquean. */
  locked: boolean;
  onClick: () => void;
}

function Seat({ number, status, locked, onClick }: SeatProps) {
  const shouldReduceMotion = useReducedMotion();
  const isOccupied = status === 'vendida' || status === 'reservada';
  const isSelected = status === 'seleccionada';
  const isBlocked = isOccupied || (locked && !isSelected);

  return (
    <motion.button
      type="button"
      disabled={isBlocked}
      onClick={onClick}
      variants={seatVariants}
      whileHover={isBlocked || shouldReduceMotion ? undefined : { scale: 1.05 }}
      whileTap={isBlocked || shouldReduceMotion ? undefined : { scale: 0.92 }}
      transition={{ type: 'spring', stiffness: 400, damping: 17 }}
      aria-label={`Asiento ${number}, ${status}`}
      aria-pressed={isSelected}
      className={cn(
        'relative flex h-12 w-full flex-col items-center justify-center rounded-t-xl rounded-b-lg border pb-1.5 text-xs font-semibold tabular-nums transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card',
        status === 'disponible' &&
          !locked &&
          'cursor-pointer border-border bg-card text-foreground hover:border-primary/60 hover:bg-muted/70',
        status === 'disponible' &&
          locked &&
          'cursor-not-allowed border-border bg-card text-foreground opacity-45',
        isSelected &&
          'cursor-pointer border-primary bg-primary text-primary-foreground shadow-sm',
        isOccupied &&
          'cursor-not-allowed border-border/70 bg-muted/80 text-[#2F3E46] dark:text-muted-foreground',
        status === 'reservada' && 'border-dashed',
      )}
    >
      {isOccupied ? <OccupiedPersonIcon /> : <span>{number}</span>}
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-x-1.5 bottom-1 h-1.5 rounded-full transition-colors duration-200',
          status === 'disponible' && 'bg-border',
          isSelected && 'bg-primary-foreground/55',
          isOccupied && 'bg-foreground/20',
        )}
      />
    </motion.button>
  );
}

interface SeatMapProps {
  occupied: OccupiedSeats;
  selected: number[];
  locked: boolean;
  onToggle: (seatNumber: number) => void;
}

export function SeatMap({ occupied, selected, locked, onToggle }: SeatMapProps) {
  return (
    <div className="space-y-5">
      <div className="mx-auto w-full max-w-md rounded-[40px] border-[3px] border-foreground/20 bg-card/70 p-5 shadow-[var(--shadow-bento)] sm:p-6">
        {/* Cabina del conductor */}
        <div className="mb-5 flex items-center justify-between border-b border-border pb-4 text-muted-foreground">
          <div className="flex items-center gap-2">
            <SteeringWheelIcon />
            <span className="text-xs font-semibold tracking-[0.12em] uppercase">
              Cabina del Conductor
            </span>
          </div>
          <span className="text-[11px] font-medium tabular-nums">
            {TOTAL_SEATS} sillas
          </span>
        </div>

        {/* Columna central (auto) = pasillo */}
        <motion.div
          className="grid grid-cols-[1fr_1fr_auto_1fr_1fr] gap-4"
          variants={gridVariants}
        >
          {ROWS.map(([leftA, leftB, rightA, rightB], rowIndex) => (
            <Fragment key={rowIndex}>
              {[leftA, leftB, null, rightA, rightB].map((seatNumber, colIndex) => {
                if (seatNumber === null) {
                  return (
                    <div
                      key={`aisle-${rowIndex}-${colIndex}`}
                      aria-hidden="true"
                      className="w-8 sm:w-12"
                    />
                  );
                }

                const status: SeatStatus = selected.includes(seatNumber)
                  ? 'seleccionada'
                  : (occupied[seatNumber] ?? 'disponible');

                return (
                  <Seat
                    key={seatNumber}
                    number={seatNumber}
                    status={status}
                    locked={locked}
                    onClick={() => onToggle(seatNumber)}
                  />
                );
              })}
            </Fragment>
          ))}
        </motion.div>
      </div>

      {/* Leyenda */}
      <ul
        aria-label="Estados de los asientos"
        className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground"
      >
        <li className="flex items-center gap-2">
          <span className="h-3.5 w-3.5 rounded border border-border bg-card" />
          <span>Disponible</span>
        </li>
        <li className="flex items-center gap-2">
          <span className="h-3.5 w-3.5 rounded border border-primary bg-primary" />
          <span>Seleccionada</span>
        </li>
        <li className="flex items-center gap-2">
          <span className="flex h-3.5 w-3.5 items-center justify-center rounded border border-border/70 bg-muted/80 text-[#2F3E46] dark:text-muted-foreground">
            <OccupiedPersonIcon className="h-2.5 w-2.5" />
          </span>
          <span>Ocupada</span>
        </li>
      </ul>
    </div>
  );
}
