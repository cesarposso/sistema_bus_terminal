import { useMemo, useState } from 'react';
import { AlertTriangle, Bus, Lock, Radio } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';

import { BentoCard } from '@/components/ui/bento-card';
import { useViajesAdmin } from '@/hooks/useViajes';
import { formatTimeShort } from '@/lib/date';
import { cn } from '@/lib/utils';

type FiltroFlota = 'TODOS' | 'CRITICOS' | 'NORMALES';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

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

export function Panel() {
  const reduceMotion = Boolean(useReducedMotion());
  const { data: viajes = [], isLoading } = useViajesAdmin();
  const [filtro, setFiltro] = useState<FiltroFlota>('TODOS');

  const metricas = useMemo(() => {
    const totalCapacidad = viajes.reduce(
      (acc, v) => acc + (v.capacidadTotal ?? 40),
      0,
    );
    const totalLibres = viajes.reduce(
      (acc, v) => acc + (v.cuposDisponibles ?? 10),
      0,
    );
    const ocupadas = Math.max(0, totalCapacidad - totalLibres);
    const ocupacionPct =
      totalCapacidad > 0 ? Math.round((ocupadas / totalCapacidad) * 100) : 0;
    const criticos = viajes.filter((v) => (v.cuposDisponibles ?? 10) <= 4);
    const criticosPct =
      viajes.length > 0
        ? Math.round((criticos.length / viajes.length) * 100)
        : 0;

    return {
      ocupadas,
      totalCapacidad,
      ocupacionPct,
      criticosCount: criticos.length,
      criticosPct,
    };
  }, [viajes]);

  const viajesVisibles = useMemo(() => {
    return viajes.filter((v) => {
      const esCritico = (v.cuposDisponibles ?? 10) <= 4;
      if (filtro === 'CRITICOS') return esCritico;
      if (filtro === 'NORMALES') return !esCritico;
      return true;
    });
  }, [filtro, viajes]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-bold tracking-tight">
            Panel operativo
          </h1>
          <p className="text-sm text-muted-foreground">
            Supervisión de ocupación de flota, bloqueos temporales y alertas de
            salidas.
          </p>
        </div>

        <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-medium text-emerald-900 dark:text-emerald-200">
          <Radio className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Telemetría activa · Demo local</span>
        </span>
      </div>

      {/* Medidores tipo velocímetro: escala neutra, alerta encendida solo en dato crítico */}
      <div className="grid gap-4 md:grid-cols-3">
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
          subtitle={`≤ 4 sillas libres (${metricas.criticosPct}% de la flota)`}
          percent={Math.max(18, metricas.criticosPct * 2)}
          critical={metricas.criticosCount > 0}
          reduceMotion={reduceMotion}
        />
      </div>

      {/* Tabla operativa de salidas + feed de bloqueos y alertas */}
      <div className="grid gap-6 lg:grid-cols-[1.45fr_1fr] lg:items-start">
        <BentoCard className="space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="inline-flex items-center gap-2 font-display text-lg font-semibold">
              <Bus className="h-4 w-4 text-primary dark:text-secondary" aria-hidden="true" />
              <span>Estado de salidas</span>
            </h2>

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
          </div>

          {isLoading ? (
            <p className="py-6 text-sm text-muted-foreground">
              Cargando programación de flota...
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {viajesVisibles.slice(0, 7).map((viaje) => {
                const cap = viaje.capacidadTotal ?? 40;
                const libres = viaje.cuposDisponibles ?? 10;
                const pct = Math.min(
                  100,
                  Math.max(0, Math.round(((cap - libres) / cap) * 100)),
                );
                const critico = libres <= 4;

                return (
                  <li
                    key={viaje.idViaje}
                    className="grid items-center gap-3 py-3.5 sm:grid-cols-[1.2fr_auto_1fr]"
                  >
                    <div>
                      <p className="font-display text-sm font-semibold">
                        {viaje.origen} → {viaje.destino}
                      </p>
                      <p className="tabular-nums text-xs text-muted-foreground">
                        {formatTimeShort(viaje.fechaHoraSalida)} · Bus{' '}
                        {viaje.placaBus ?? '—'}
                      </p>
                    </div>

                    <span
                      className={cn(
                        'tabular-nums w-fit rounded-full px-2.5 py-0.5 text-xs font-medium',
                        critico
                          ? 'bg-destructive/15 text-destructive'
                          : 'bg-muted text-foreground/85',
                      )}
                    >
                      {libres} libres
                    </span>

                    <div className="flex items-center gap-2.5">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          style={{ width: `${pct}%` }}
                          className={cn(
                            'h-full rounded-full',
                            critico ? 'bg-destructive' : 'bg-primary',
                          )}
                        />
                      </div>
                      <span className="tabular-nums w-9 text-right text-xs font-medium text-muted-foreground">
                        {pct}%
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </BentoCard>

        <BentoCard className="space-y-4 p-5 sm:p-6">
          <h2 className="inline-flex items-center gap-2 font-display text-lg font-semibold">
            <Lock className="h-4 w-4 text-primary dark:text-secondary" aria-hidden="true" />
            <span>Bloqueos y alertas en vivo</span>
          </h2>

          <ul className="space-y-3">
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
      </div>
    </div>
  );
}
