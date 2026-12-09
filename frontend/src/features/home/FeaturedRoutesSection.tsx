import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  motion,
  useInView,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { ScrambleText } from '@/components/ui/scramble-text';
import { useBuscarViajes } from '@/hooks/useViajes';
import { computeDurationMinutes, formatDuration } from '@/lib/date';
import { getDestinationMedia } from '@/lib/destinationImages';
import { cn } from '@/lib/utils';
import type { Viaje } from '@/types';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const MAX_FEATURED = 4;

interface RutaDestacada {
  idViaje: number;
  origen: string;
  destino: string;
  tarifa: number;
  duracion: string;
  disponibilidad: string;
  critico: boolean;
  etiquetaSalida: string;
  subtitulo: string;
  image: string;
  alt: string;
}

const bogotaDayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const bogotaShortDateFormatter = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: 'numeric',
  month: 'short',
});

const bogotaTimeFormatter = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function formatDepartureBadge(isoDate: string): { badge: string; hora: string } {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return { badge: 'PRÓXIMA SALIDA', hora: '--:--' };
  }
  const hora = bogotaTimeFormatter.format(date);
  const now = new Date();
  const todayKey = bogotaDayFormatter.format(now);
  const tomorrowKey = bogotaDayFormatter.format(
    new Date(now.getTime() + 86_400_000),
  );
  const tripKey = bogotaDayFormatter.format(date);

  if (tripKey === todayKey) return { badge: `HOY · ${hora}`, hora };
  if (tripKey === tomorrowKey) return { badge: `MAÑANA · ${hora}`, hora };
  return {
    badge: `${bogotaShortDateFormatter.format(date).toUpperCase()} · ${hora}`,
    hora,
  };
}

function selectFeaturedTrips(viajes: Viaje[]): RutaDestacada[] {
  const sorted = [...viajes]
    .filter((v) => v.estado === 'PROGRAMADO')
    .sort(
      (a, b) =>
        new Date(a.fechaHoraSalida).getTime() -
        new Date(b.fechaHoraSalida).getTime(),
    );

  const picked: Viaje[] = [];
  const usedDest = new Set<string>();
  const usedRoute = new Set<string>();

  for (const v of sorted) {
    if (picked.length >= MAX_FEATURED) break;
    const destKey = v.destino.trim().toLowerCase();
    if (usedDest.has(destKey)) continue;
    usedDest.add(destKey);
    usedRoute.add(`${v.origen.trim().toLowerCase()}->${destKey}`);
    picked.push(v);
  }

  for (const v of sorted) {
    if (picked.length >= MAX_FEATURED) break;
    const routeKey = `${v.origen.trim().toLowerCase()}->${v.destino.trim().toLowerCase()}`;
    if (usedRoute.has(routeKey)) continue;
    usedRoute.add(routeKey);
    picked.push(v);
  }

  return picked.map((v) => {
    const media = getDestinationMedia(v.destino);
    const { badge, hora } = formatDepartureBadge(v.fechaHoraSalida);
    const durMin = computeDurationMinutes(
      v.fechaHoraSalida,
      v.fechaHoraLlegadaEstimada,
    );
    const cupos = v.cuposDisponibles;
    const critico = cupos !== null && cupos !== undefined && cupos <= 5;
    const disponibilidad =
      cupos === null || cupos === undefined
        ? 'Cupos en vivo'
        : cupos <= 0
          ? 'Agotado'
          : cupos === 1
            ? 'Último cupo'
            : cupos <= 5
              ? `Últimos ${cupos} cupos`
              : `${cupos} cupos disponibles`;

    const detalleBus = v.placaBus ? `BUS ${v.placaBus}` : 'FLOTA INTERMUNICIPAL';
    return {
      idViaje: v.idViaje,
      origen: v.origen,
      destino: v.destino,
      tarifa: Number(v.precio) || 0,
      duracion: formatDuration(durMin),
      disponibilidad,
      critico,
      etiquetaSalida: badge,
      subtitulo: `SALIDA ${hora} • ${detalleBus} • EMBARQUE DIGITAL`,
      image: media.src,
      alt: `${media.alt} para la ruta ${v.origen} — ${v.destino}`,
    };
  });
}

interface FeaturedRouteCardProps {
  ruta: RutaDestacada;
}

function FeaturedRouteCard({ ruta }: FeaturedRouteCardProps) {
  const shouldReduceMotion = useReducedMotion();
  const cardRef = useRef<HTMLLIElement | null>(null);
  const imageWrapRef = useRef<HTMLDivElement | null>(null);
  const textWrapRef = useRef<HTMLDivElement | null>(null);

  // Observadores sobre contenedores SIN clip-path para que IntersectionObserver nunca falle
  const isImageInView = useInView(imageWrapRef, { once: false, amount: 0.2 });
  const isTextInView = useInView(textWrapRef, { once: false, amount: 0.2 });

  const [triggerScramble, setTriggerScramble] = useState(false);

  const { scrollYProgress } = useScroll({
    target: cardRef,
    offset: ['start end', 'end start'],
  });

  const imageY = useTransform(scrollYProgress, [0, 1], [-16, 16]);

  useEffect(() => {
    if (shouldReduceMotion) return;

    const delay = isTextInView ? 80 : 0;
    const timer = window.setTimeout(() => {
      setTriggerScramble(isTextInView);
    }, delay);

    return () => window.clearTimeout(timer);
  }, [isTextInView, shouldReduceMotion]);

  const href = `/buscar?origen=${encodeURIComponent(ruta.origen)}&destino=${encodeURIComponent(ruta.destino)}`;

  return (
    <li ref={cardRef} className="min-w-0">
      <Link
        to={href}
        className="route-card group block rounded-[28px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
      >
        {/* Imagen siempre visible (opacity: 1) con escala rápida 0.94 -> 1 en 0.32s */}
        <div ref={imageWrapRef}>
          <motion.div
            initial={false}
            animate={{
              scale: shouldReduceMotion || isImageInView ? 1 : 0.94,
            }}
            transition={{
              duration: shouldReduceMotion ? 0.01 : isImageInView ? 0.32 : 0.2,
              ease: EASE_OUT,
            }}
          >
            <div className="route-frame relative aspect-[4/3] min-h-[240px] overflow-hidden rounded-[28px] border border-border bg-card shadow-[var(--shadow-bento)] sm:min-h-[380px] lg:min-h-[420px]">
              <motion.div
                style={shouldReduceMotion ? undefined : { y: imageY }}
                className="absolute inset-x-0 -inset-y-6"
              >
                <img
                  src={ruta.image}
                  alt={ruta.alt}
                  loading="lazy"
                  className="route-image h-full w-full object-cover"
                />
              </motion.div>

              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#2F3E46]/72 via-[#2F3E46]/12 to-transparent"
              />

              <div className="absolute inset-x-4 top-4 flex flex-wrap items-center justify-between gap-2 sm:inset-x-6 sm:top-6">
                <span className="rounded-full border border-[#CAD2C5]/25 bg-[#2F3E46]/75 px-3.5 py-1 text-[11px] font-medium tracking-[0.12em] text-[#CAD2C5] backdrop-blur-md">
                  {ruta.etiquetaSalida}
                </span>
                <span className="tabular-nums rounded-full border border-[#CAD2C5]/25 bg-[#2F3E46]/75 px-3.5 py-1 text-[11px] font-medium text-[#FFFFFF] backdrop-blur-md">
                  {ruta.duracion}
                </span>
              </div>
            </div>
          </motion.div>
        </div>

        {/* Escáner de arriba hacia abajo exclusivamente en los textos inferiores */}
        <div ref={textWrapRef} className="mt-5 space-y-3 px-1.5">
          <motion.div
            initial={false}
            animate={
              shouldReduceMotion
                ? { opacity: 1 }
                : isTextInView
                  ? { clipPath: 'inset(0% 0% 0% 0%)', opacity: 1 }
                  : { clipPath: 'inset(0% 0% 100% 0%)', opacity: 0 }
            }
            transition={{
              duration: shouldReduceMotion ? 0.01 : isTextInView ? 0.45 : 0.18,
              ease: EASE_OUT,
            }}
          >
            <ScrambleText
              as="span"
              text={ruta.subtitulo}
              trigger={shouldReduceMotion ? true : triggerScramble}
              className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase"
            />
          </motion.div>

          <motion.div
            initial={false}
            animate={
              shouldReduceMotion
                ? { opacity: 1 }
                : isTextInView
                  ? { clipPath: 'inset(0% 0% 0% 0%)', opacity: 1 }
                  : { clipPath: 'inset(0% 0% 100% 0%)', opacity: 0 }
            }
            transition={{
              duration: shouldReduceMotion ? 0.01 : isTextInView ? 0.45 : 0.18,
              delay: !shouldReduceMotion && isTextInView ? 0.08 : 0,
              ease: EASE_OUT,
            }}
            className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2"
          >
            <h3 className="relative flex items-center overflow-hidden font-display text-2xl font-semibold tracking-tight sm:text-[1.65rem] xl:text-[1.8rem]">
              <ArrowRight
                className="route-arrow pointer-events-none absolute left-0 h-5 w-5 text-primary dark:text-secondary"
                aria-hidden="true"
              />
              <span className="route-title-text inline-block">
                {ruta.origen} → {ruta.destino}
              </span>
            </h3>

            <div className="flex items-center gap-2.5">
              <span
                className={cn(
                  'tabular-nums rounded-full px-3 py-0.5 text-xs font-semibold',
                  ruta.critico
                    ? 'border border-destructive/40 bg-destructive/15 text-[#BE123C] dark:bg-destructive/20 dark:text-[#FDA4AF]'
                    : 'border border-border bg-secondary/20 text-foreground',
                )}
              >
                {ruta.disponibilidad}
              </span>
              <span className="tabular-nums text-base font-semibold text-foreground sm:text-lg">
                ${ruta.tarifa.toLocaleString('es-CO')}
              </span>
            </div>
          </motion.div>
        </div>
      </Link>
    </li>
  );
}

export function FeaturedRoutesSection() {
  const shouldReduceMotion = useReducedMotion();
  const headingWrapRef = useRef<HTMLDivElement | null>(null);
  // Contenedor externo sin clip-path para disparo temprano y seguro (amount: 0.05)
  const isHeadingInView = useInView(headingWrapRef, {
    once: false,
    amount: 0.05,
  });
  const { data: viajes, isLoading, isError } = useBuscarViajes();
  const rutas = useMemo(() => selectFeaturedTrips(viajes ?? []), [viajes]);

  return (
    <section
      aria-labelledby="heading-rutas"
      className="mx-auto mt-36 w-full max-w-[1440px] space-y-12 px-6 md:mt-52 md:pr-14 md:pl-24"
    >
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div ref={headingWrapRef} className="py-1">
          <motion.h2
            id="heading-rutas"
            initial={false}
            animate={
              shouldReduceMotion
                ? { clipPath: 'inset(0% 0% 0% 0%)', opacity: 1 }
                : isHeadingInView
                  ? { clipPath: 'inset(0% 0% 0% 0%)', opacity: 1 }
                  : { clipPath: 'inset(0% 0% 100% 0%)', opacity: 1 }
            }
            transition={{
              duration: shouldReduceMotion
                ? 0.01
                : isHeadingInView
                  ? 0.55
                  : 0.2,
              ease: EASE_OUT,
            }}
            className="font-display text-3xl font-bold leading-[1.02] tracking-[-0.03em] text-foreground sm:text-4xl md:text-6xl"
          >
            Próximas Salidas
          </motion.h2>
        </div>

        <div className="flex flex-col items-start gap-4 sm:items-end">
          <p className="max-w-xs text-xs leading-relaxed tracking-[0.14em] text-muted-foreground uppercase sm:text-right">
            Viajes programados en tiempo real con tarifas y cupos actualizados
            directamente desde la terminal.
          </p>
          <Link to="/buscar">
            <Button variant="outline" className="rounded-full px-5">
              <span>Ver todas las rutas</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </Link>
        </div>
      </div>

      {isLoading ? (
        <ul className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:gap-12">
          {Array.from({ length: MAX_FEATURED }).map((_, idx) => (
            <li key={idx} className="space-y-4">
              <div className="aspect-[4/3] min-h-[240px] animate-pulse rounded-[28px] border border-border bg-muted/60 sm:min-h-[380px] lg:min-h-[420px]" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-muted/60" />
              <div className="h-7 w-1/2 animate-pulse rounded bg-muted/60" />
            </li>
          ))}
        </ul>
      ) : rutas.length > 0 ? (
        <ul className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:gap-12">
          {rutas.map((ruta) => (
            <FeaturedRouteCard key={ruta.idViaje} ruta={ruta} />
          ))}
        </ul>
      ) : (
        <div className="rounded-[28px] border border-border bg-card p-8 text-center shadow-[var(--shadow-bento)]">
          <p className="text-sm text-muted-foreground">
            {isError
              ? 'No pudimos cargar las próximas salidas en este momento.'
              : 'No hay viajes programados disponibles por ahora.'}
          </p>
          <Link to="/buscar" className="mt-4 inline-block">
            <Button variant="outline" className="rounded-full px-5">
              <span>Explorar buscador de viajes</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </Link>
        </div>
      )}
    </section>
  );
}
