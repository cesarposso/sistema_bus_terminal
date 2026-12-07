import { Fragment, useMemo } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

import { cn } from '@/lib/utils';

export type SeatStatus =
  | 'disponible'
  | 'vendida'
  | 'reservada'
  | 'ocupada'
  | 'seleccionada';
export type OccupiedSeats = Record<number, 'vendida' | 'reservada' | 'ocupada'>;

const DEFAULT_TOTAL_SEATS = 40;

const chassisSvgVariants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.1,
    },
  },
};

interface ShardOffset {
  x: number;
  y: number;
  rotate: number;
}

const pieceVariants = {
  hidden: ({ x, y, rotate }: ShardOffset) => ({
    opacity: 0,
    x,
    y,
    rotate,
    scale: 0.8,
  }),
  visible: {
    opacity: 1,
    x: 0,
    y: 0,
    rotate: 0,
    scale: 1,
    transition: { type: 'spring' as const, stiffness: 200, damping: 18 },
  },
};

const seatVariants = {
  hidden: { opacity: 0, scale: 0.8 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: { type: 'spring' as const, stiffness: 300, damping: 20 },
  },
};

function buildSeatRows(seatCount: number): (number | null)[][] {
  const rowCount = Math.ceil(seatCount / 4);
  return Array.from({ length: rowCount }, (_, rowIndex) => {
    const base = rowIndex * 4;
    return [1, 2, 3, 4].map((offset) => {
      const seatNumber = base + offset;
      return seatNumber <= seatCount ? seatNumber : null;
    });
  });
}

const CHASSIS_PATHS: { d: string; offset: ShardOffset; dashed?: boolean }[] = [
  // 1. Nariz frontal central
  {
    d: 'M 140 12 C 180 8 215 8 250 8 C 285 8 320 8 360 12',
    offset: { x: 0, y: -95, rotate: 0 },
  },
  // 2. Esquina frontal izquierda
  {
    d: 'M 8 88 V 52 C 8 24 58 15 140 12',
    offset: { x: -90, y: -80, rotate: -6 },
  },
  // 3. Esquina frontal derecha
  {
    d: 'M 492 88 V 52 C 492 24 442 15 360 12',
    offset: { x: 90, y: -80, rotate: 6 },
  },
  // 4. Parabrisas panorámico
  {
    d: 'M 30 62 C 42 30 112 18 250 18 C 388 18 458 30 470 62 Z',
    offset: { x: 0, y: -75, rotate: 2 },
  },
  // 5. Volante en cabina izquierda
  {
    d: 'M 84 72 a 12 12 0 1 0 24 0 a 12 12 0 1 0 -24 0 M 84 72 H 108 M 96 72 V 84',
    offset: { x: -75, y: -55, rotate: -8 },
  },
  // 6. Consola central del tablero
  {
    d: 'M 196 88 V 66 H 304 V 88 Z',
    offset: { x: 10, y: -65, rotate: -3 },
  },
  // 7. Retrovisor izquierdo
  {
    d: 'M 8 58 L 2 52 V 72 L 8 68',
    offset: { x: -120, y: -40, rotate: -10 },
  },
  // 8. Retrovisor derecho
  {
    d: 'M 492 58 L 498 52 V 72 L 492 68',
    offset: { x: 120, y: -40, rotate: 10 },
  },
  // 9. Muro izquierdo delantero y paso de rueda frontal
  {
    d: 'M 8 88 V 176 H 3 V 244 H 8 V 426',
    offset: { x: -115, y: -25, rotate: -4 },
  },
  // 10. Muro derecho delantero y paso de rueda frontal
  {
    d: 'M 492 88 V 176 H 497 V 244 H 492 V 426',
    offset: { x: 115, y: -25, rotate: 4 },
  },
  // 11. Muro izquierdo trasero y paso de rueda posterior
  {
    d: 'M 8 426 V 556 H 3 V 624 H 8 V 766',
    offset: { x: -115, y: 35, rotate: 4 },
  },
  // 12. Muro derecho trasero y paso de rueda posterior
  {
    d: 'M 492 426 V 556 H 497 V 624 H 492 V 766',
    offset: { x: 115, y: 35, rotate: -4 },
  },
  // 13. Parachoques curvo trasero
  {
    d: 'M 8 766 C 8 784 64 792 250 792 C 436 792 492 784 492 766',
    offset: { x: 0, y: 95, rotate: 0 },
  },
];

const CHASSIS_LINES: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  offset: ShardOffset;
  dashed?: boolean;
  faded?: boolean;
}[] = [
  // 14. Divisor punteado de cabina del conductor
  {
    x1: 20,
    y1: 88,
    x2: 480,
    y2: 88,
    offset: { x: 0, y: -50, rotate: 0 },
    dashed: true,
  },
  // 15. Peldaños de acceso derecho
  {
    x1: 392,
    y1: 72,
    x2: 454,
    y2: 72,
    offset: { x: 80, y: -50, rotate: 5 },
  },
  // 16. Riel interior izquierdo
  {
    x1: 14,
    y1: 96,
    x2: 14,
    y2: 758,
    offset: { x: -85, y: 10, rotate: -2 },
    faded: true,
  },
  // 17. Riel interior derecho
  {
    x1: 486,
    y1: 96,
    x2: 486,
    y2: 758,
    offset: { x: 85, y: 10, rotate: 2 },
    faded: true,
  },
  // 18. Mampara y rejilla trasera
  {
    x1: 20,
    y1: 772,
    x2: 480,
    y2: 772,
    offset: { x: 0, y: 75, rotate: 0 },
  },
];

function buildChassisGeometry(rowCount: number) {
  const height = Math.max(460, 140 + rowCount * 66);
  const midY = Math.round(height * 0.52);
  const rearY = height - 34;
  const wheelTop = Math.max(midY + 24, height - 244);
  const wheelBot = Math.max(wheelTop + 48, height - 176);

  const paths: { d: string; offset: ShardOffset; dashed?: boolean }[] = [
    ...CHASSIS_PATHS.slice(0, 8),
    {
      d: `M 8 88 V 176 H 3 V 244 H 8 V ${midY}`,
      offset: { x: -115, y: -25, rotate: -4 },
    },
    {
      d: `M 492 88 V 176 H 497 V 244 H 492 V ${midY}`,
      offset: { x: 115, y: -25, rotate: 4 },
    },
    {
      d: `M 8 ${midY} V ${wheelTop} H 3 V ${wheelBot} H 8 V ${rearY}`,
      offset: { x: -115, y: 35, rotate: 4 },
    },
    {
      d: `M 492 ${midY} V ${wheelTop} H 497 V ${wheelBot} H 492 V ${rearY}`,
      offset: { x: 115, y: 35, rotate: -4 },
    },
    {
      d: `M 8 ${rearY} C 8 ${height - 16} 64 ${height - 8} 250 ${height - 8} C 436 ${height - 8} 492 ${height - 16} 492 ${rearY}`,
      offset: { x: 0, y: 95, rotate: 0 },
    },
  ];

  const lines = [
    ...CHASSIS_LINES.slice(0, 2),
    {
      x1: 14,
      y1: 96,
      x2: 14,
      y2: height - 42,
      offset: { x: -85, y: 10, rotate: -2 },
      faded: true,
    },
    {
      x1: 486,
      y1: 96,
      x2: 486,
      y2: height - 42,
      offset: { x: 85, y: 10, rotate: 2 },
      faded: true,
    },
    {
      x1: 20,
      y1: height - 28,
      x2: 480,
      y2: height - 28,
      offset: { x: 0, y: 75, rotate: 0 },
    },
  ];

  return { height, paths, lines };
}

function BusChassisSvg({
  reduceMotion,
  rowCount,
}: {
  reduceMotion: boolean;
  rowCount: number;
}) {
  const { height, paths, lines } = useMemo(
    () => buildChassisGeometry(rowCount),
    [rowCount],
  );
  return (
    <motion.svg
      viewBox={`0 0 500 ${height}`}
      preserveAspectRatio="none"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      variants={chassisSvgVariants}
      initial={reduceMotion ? false : 'hidden'}
      animate="visible"
      style={{ filter: 'drop-shadow(0 0 6px rgba(132,169,140,0.6))' }}
      className="pointer-events-none absolute inset-0 z-0 h-full w-full text-primary"
    >
      {paths.map((piece, index) => (
        <motion.path
          key={`path-${index}`}
          d={piece.d}
          custom={piece.offset}
          variants={pieceVariants}
          strokeDasharray={piece.dashed ? '4 4' : undefined}
          vectorEffect="non-scaling-stroke"
        />
      ))}

      {lines.map((line, index) => (
        <motion.line
          key={`line-${index}`}
          x1={line.x1}
          y1={line.y1}
          x2={line.x2}
          y2={line.y2}
          custom={line.offset}
          variants={pieceVariants}
          strokeDasharray={line.dashed ? '4 4' : undefined}
          strokeOpacity={line.faded ? 0.55 : undefined}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </motion.svg>
  );
}

export interface SeatProps {
  number: number;
  status: SeatStatus;
  /** Cupo de 5 sillas lleno: las disponibles se bloquean. */
  locked: boolean;
  scarce?: boolean;
  onClick: () => void;
}

export function Seat({
  number,
  status,
  locked,
  scarce = false,
  onClick,
}: SeatProps) {
  const shouldReduceMotion = useReducedMotion();
  const reduceMotion = Boolean(shouldReduceMotion);
  const isOccupied =
    status === 'vendida' || status === 'reservada' || status === 'ocupada';
  const isSelected = status === 'seleccionada';
  const isBlocked = isOccupied || (locked && !isSelected);

  return (
    <motion.button
      type="button"
      disabled={isBlocked}
      onClick={onClick}
      variants={seatVariants}
      whileHover={isBlocked || reduceMotion ? undefined : { scale: 1.05 }}
      whileTap={isBlocked || reduceMotion ? undefined : { scale: 0.92 }}
      transition={{ type: 'spring', stiffness: 400, damping: 17 }}
      aria-label={`Asiento ${number}, ${isOccupied ? 'ocupada' : status}`}
      aria-pressed={isSelected}
      className={cn(
        'group relative flex h-11 w-full items-center justify-center rounded-xl border p-0.5 text-xs font-semibold tabular-nums transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card sm:h-12',
        status === 'disponible' &&
          !locked &&
          'cursor-pointer border-border/80 bg-muted/85 text-foreground hover:border-secondary/65 dark:bg-[#26333A]',
        status === 'disponible' &&
          !locked &&
          scarce &&
          'border-destructive/50 ring-1 ring-destructive/25',
        status === 'disponible' &&
          locked &&
          'cursor-not-allowed border-border/60 bg-muted/65 text-foreground opacity-45 dark:bg-[#26333A]',
        isSelected &&
          'cursor-pointer border-secondary/80 bg-primary text-[#182226] shadow-sm',
        isOccupied &&
          'cursor-not-allowed border-border/50 bg-muted/40 text-muted-foreground/75 opacity-65',
        status === 'reservada' && 'border-dashed',
      )}
    >
      <svg
        viewBox="0 0 48 52"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
        className="pointer-events-none h-full w-full"
      >
        {/* Apoyabrazos izquierdo y derecho */}
        <rect
          x="2.5"
          y="10"
          width="5.5"
          height="27"
          rx="2.75"
          strokeWidth={1.25}
          className={cn(
            'transition-colors duration-200',
            status === 'disponible' && 'fill-background/85 stroke-border',
            isSelected && 'fill-primary stroke-secondary/80',
            isOccupied && 'fill-muted/50 stroke-border/60',
          )}
        />
        <rect
          x="40"
          y="10"
          width="5.5"
          height="27"
          rx="2.75"
          strokeWidth={1.25}
          className={cn(
            'transition-colors duration-200',
            status === 'disponible' && 'fill-background/85 stroke-border',
            isSelected && 'fill-primary stroke-secondary/80',
            isOccupied && 'fill-muted/50 stroke-border/60',
          )}
        />

        {/* Cojín base */}
        <rect
          x="8.5"
          y="6"
          width="31"
          height="32"
          rx="7"
          strokeWidth={1.3}
          className={cn(
            'transition-colors duration-200',
            status === 'disponible' &&
              'fill-card/90 stroke-border group-hover:stroke-secondary/60 dark:fill-[#2B3B43]',
            isSelected && 'fill-secondary stroke-primary-foreground/35',
            isOccupied && 'fill-muted/55 stroke-border/60',
          )}
        />
        <path
          d="M 14 13.5 H 34"
          strokeWidth={1}
          strokeLinecap="round"
          className={cn(
            status === 'disponible' && 'stroke-border/70',
            isSelected && 'stroke-[#182226]/25',
            isOccupied && 'stroke-border/45',
          )}
        />

        {/* Respaldo ergonómico */}
        <path
          d="M 7 36.5 C 7 34.5 9 33.5 11.5 33.5 H 36.5 C 39 33.5 41 34.5 41 36.5 V 41.5 C 41 45 38 47.5 34 47.5 H 14 C 10 47.5 7 45 7 41.5 Z"
          strokeWidth={1.25}
          className={cn(
            'transition-colors duration-200',
            status === 'disponible' && 'fill-background/90 stroke-border',
            isSelected && 'fill-primary stroke-secondary/80',
            isOccupied && 'fill-muted/60 stroke-border/60',
          )}
        />

        {/* Silueta vectorial de pasajero si está ocupada */}
        {isOccupied && (
          <g className="fill-current stroke-current">
            <circle cx="24" cy="17.5" r="3.8" stroke="none" />
            <path
              d="M 15.5 29 C 16.5 24.4 19.7 22.6 24 22.6 C 28.3 22.6 31.5 24.4 32.5 29"
              fill="none"
              strokeWidth={2.2}
              strokeLinecap="round"
            />
          </g>
        )}
      </svg>

      {!isOccupied && (
        <span className="pointer-events-none absolute inset-x-0 top-[36%] -translate-y-1/2 text-center">
          {number}
        </span>
      )}
    </motion.button>
  );
}

export interface SeatMapProps {
  occupied: OccupiedSeats;
  selected: number[];
  locked: boolean;
  totalSeats?: number;
  availableSeats?: number;
  onToggle: (seatNumber: number) => void;
}

export function SeatMap({
  occupied,
  selected,
  locked,
  totalSeats,
  availableSeats,
  onToggle,
}: SeatMapProps) {
  const shouldReduceMotion = useReducedMotion();
  const reduceMotion = Boolean(shouldReduceMotion);
  const seatCount = Math.max(4, totalSeats ?? DEFAULT_TOTAL_SEATS);
  const rows = useMemo(() => buildSeatRows(seatCount), [seatCount]);
  const gridFreeCount = seatCount - Object.keys(occupied).length;
  const totalFree = availableSeats ?? Math.max(0, gridFreeCount);
  const isScarce = totalFree < 5;

  return (
    <AnimatePresence>
      <div className="space-y-5">
        <div className="relative mx-auto w-full max-w-md rounded-3xl px-4 py-8">
          {isScarce && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-3xl ring-1 ring-destructive/35 shadow-[0_0_28px_-4px_rgba(225,29,72,0.32)] motion-safe:animate-[pulse_2.8s_cubic-bezier(0.4,0,0.6,1)_infinite]"
            />
          )}
          <BusChassisSvg reduceMotion={reduceMotion} rowCount={rows.length} />

          <div className="relative z-10 mx-2 mb-4 flex items-center justify-between pt-12 text-[11px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
            <span>Cabina del Conductor</span>
            {isScarce ? (
              <span className="tabular-nums text-destructive">
                Últimos {totalFree} {totalFree === 1 ? 'cupo' : 'cupos'}
              </span>
            ) : (
              <span className="tabular-nums">{seatCount} sillas</span>
            )}
          </div>

          <motion.div
            className="relative z-10 mx-2 pb-2 grid grid-cols-[1fr_1fr_auto_1fr_1fr] gap-2.5 sm:gap-3"
            variants={{
              hidden: {},
              visible: {
                transition: {
                  delayChildren: 1.0,
                  staggerChildren: Math.min(0.02, 0.4 / seatCount),
                },
              },
            }}
            initial={reduceMotion ? false : 'hidden'}
            animate="visible"
          >
            {rows.map(([leftA, leftB, rightA, rightB], rowIndex) => (
              <Fragment key={rowIndex}>
                {[leftA, leftB, null, rightA, rightB].map(
                  (seatNumber, colIndex) => {
                    if (colIndex === 2) {
                      return (
                        <div
                          key={`aisle-${rowIndex}-${colIndex}`}
                          aria-hidden="true"
                          className="w-6 sm:w-8"
                        />
                      );
                    }
                    if (seatNumber === null) {
                      return (
                        <div
                          key={`empty-${rowIndex}-${colIndex}`}
                          aria-hidden="true"
                          className="h-11 w-full sm:h-12"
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
                        scarce={isScarce}
                        onClick={() => onToggle(seatNumber)}
                      />
                    );
                  },
                )}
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
            <span className="h-3.5 w-3.5 rounded border border-border/80 bg-muted/85 dark:bg-[#26333A]" />
            <span>Disponible</span>
          </li>
          <li className="flex items-center gap-2">
            <span className="h-3.5 w-3.5 rounded border border-secondary/80 bg-primary" />
            <span>Seleccionada</span>
          </li>
          <li className="flex items-center gap-2">
            <span className="flex h-3.5 w-3.5 items-center justify-center rounded border border-border/50 bg-muted/40 opacity-75">
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="h-2.5 w-2.5 fill-current stroke-current"
              >
                <circle cx="12" cy="8.5" r="3.4" stroke="none" />
                <path
                  d="M 5.5 19 C 6.6 14.5 9 13 12 13 C 15 13 17.4 14.5 18.5 19"
                  fill="none"
                  strokeWidth={2.4}
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <span>Ocupada</span>
          </li>
        </ul>
      </div>
    </AnimatePresence>
  );
}
