import { useEffect, useRef, useState } from 'react';
import { Play, Plus } from 'lucide-react';
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import { Link } from 'react-router-dom';

import { getLenis } from '@/lib/lenis';

// Reemplaza EXPERIENCE_VIDEO_SRC cuando el clip definitivo de la flota esté en public/videos/
const EXPERIENCE_VIDEO_SRC = '/videos/experiencia-flota.mp4';
const EXPERIENCE_POSTER_SRC = '/frames/ezgif-frame-180.jpg';
const GRID_MARKERS = [0, 1, 2, 3, 4] as const;

const EXPAND_EASING = (t: number) => 1 - Math.pow(1 - t, 4);

export function ManifestoVideoSection() {
  const shouldReduceMotion = useReducedMotion();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const debounceRef = useRef<number | null>(null);
  const fallbackResetRef = useRef<number | null>(null);
  const isAutoScrollingRef = useRef(false);
  const prevProgressRef = useRef(0);

  const [videoFailed, setVideoFailed] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(min-width: 768px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (event: MediaQueryListEvent) => {
      setIsDesktop(event.matches);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const enableScrollExpand = isDesktop && !shouldReduceMotion;

  const { scrollYProgress } = useScroll({
    target: trackRef,
    offset: ['start 42%', 'end end'],
  });

  // Interrupción inmediata si el usuario mueve la rueda o toca la pantalla
  useEffect(() => {
    if (!enableScrollExpand) return;

    const cancelAssist = () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      if (fallbackResetRef.current !== null) {
        window.clearTimeout(fallbackResetRef.current);
        fallbackResetRef.current = null;
      }
      if (isAutoScrollingRef.current) {
        isAutoScrollingRef.current = false;
        if (!getLenis()) {
          window.scrollTo({ top: window.scrollY, behavior: 'auto' });
        }
      }
    };

    window.addEventListener('wheel', cancelAssist, { passive: true });
    window.addEventListener('touchstart', cancelAssist, { passive: true });

    return () => {
      cancelAssist();
      window.removeEventListener('wheel', cancelAssist);
      window.removeEventListener('touchstart', cancelAssist);
    };
  }, [enableScrollExpand]);

  // Auto-scroll asistido al pausar (~420ms) mientras se expande el video hacia abajo
  useMotionValueEvent(scrollYProgress, 'change', (latest) => {
    const prev = prevProgressRef.current;
    prevProgressRef.current = latest;

    if (!enableScrollExpand || isAutoScrollingRef.current) return;

    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }

    if (latest > prev && latest >= 0.15 && latest <= 0.88) {
      debounceRef.current = window.setTimeout(() => {
        debounceRef.current = null;
        const trackEl = trackRef.current;
        if (!trackEl || isAutoScrollingRef.current) return;

        const currentP = scrollYProgress.get();
        if (currentP < 0.15 || currentP > 0.88) return;

        const trackTopDoc =
          trackEl.getBoundingClientRect().top + window.scrollY;
        const targetScrollY = Math.max(
          0,
          trackTopDoc + trackEl.offsetHeight - window.innerHeight - 4,
        );

        isAutoScrollingRef.current = true;
        const lenis = getLenis();
        if (lenis) {
          lenis.scrollTo(targetScrollY, {
            duration: 0.75,
            lock: false,
            easing: EXPAND_EASING,
            onComplete: () => {
              isAutoScrollingRef.current = false;
            },
          });
        } else {
          window.scrollTo({ top: targetScrollY, behavior: 'smooth' });
          fallbackResetRef.current = window.setTimeout(() => {
            isAutoScrollingRef.current = false;
            fallbackResetRef.current = null;
          }, 760);
        }
      }, 420);
    }
  });

  // Con origin-top-left (0% 0%), en progress=0 el video encaja en la columna izquierda
  // justo debajo del titular y frente al párrafo derecho; al scrollear viaja al centro y cubre w-[calc(100vw-2rem)].
  const videoScale = useTransform(
    scrollYProgress,
    [0, 0.5, 0.9, 1],
    [0.35, 0.72, 0.98, 1],
  );
  const videoX = useTransform(
    scrollYProgress,
    [0, 0.5, 0.9, 1],
    [84, 24, 0, 0],
  );
  const videoY = useTransform(
    scrollYProgress,
    [0, 0.5, 0.9, 1],
    [-16, 10, 0, 0],
  );
  const videoSkewX = useTransform(
    scrollYProgress,
    [0, 0.35, 0.7, 0.92, 1],
    ['0deg', '-4.5deg', '-1.5deg', '0deg', '0deg'],
  );
  const videoRotate = useTransform(
    scrollYProgress,
    [0, 0.35, 0.75, 1],
    ['0deg', '-1.2deg', '0deg', '0deg'],
  );
  const videoClipPath = useTransform(
    scrollYProgress,
    [0, 0.45, 0.9, 1],
    [
      'inset(0% 0% 0% 0% round 56px)',
      'inset(1.5% 1.5% 1.5% 1.5% round 38px)',
      'inset(0% 0% 0% 0% round 28px)',
      'inset(0% 0% 0% 0% round 28px)',
    ],
  );
  const chromeOpacity = useTransform(scrollYProgress, [0.72, 0.95], [0, 1]);
  const ctaScale = useTransform(scrollYProgress, [0.72, 0.95], [0.95, 1]);

  return (
    <section aria-labelledby="heading-manifiesto" className="relative w-full">
      {/* Bloque Manifiesto superior con columna izquierda reservada para la miniatura inicial */}
      <div className="mx-auto w-full max-w-[1440px] px-6 pt-16 md:pt-24 md:pr-14 md:pl-24">
        <h2
          id="heading-manifiesto"
          className="font-display text-[clamp(3.2rem,7.2vw,6.8rem)] font-bold leading-[0.95] tracking-[-0.03em] text-balance"
        >
          Viajar por tierra, elevado a primera clase
        </h2>

        <div className="mt-10 grid gap-8 md:mt-12 lg:grid-cols-12 lg:items-start">
          <div
            aria-hidden="true"
            className="hidden min-h-[17rem] lg:col-span-5 lg:block"
          />

          <div className="relative z-20 space-y-6 lg:col-span-6 lg:col-start-7">
            <p className="max-w-[65ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
              Cada trayecto intermunicipal está diseñado como una cabina privada
              en movimiento: poltronas cama de reclinación 160°, conectividad
              Starlink de baja latencia, aislamiento acústico en doble piso y
              embarque preferencial en nuestras salas VIP.
            </p>

            <a
              href="#servicios"
              className="inline-flex items-center gap-3 rounded-full border border-border bg-card px-5 py-2.5 text-xs font-semibold tracking-[0.14em] text-card-foreground uppercase shadow-[var(--shadow-bento)] transition-[background-color,color,transform,border-color] duration-150 ease-[var(--ease-out)] hover:bg-muted active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <span
                className="h-1.5 w-1.5 rounded-full bg-primary dark:bg-secondary"
                aria-hidden="true"
              />
              <span>NUESTRA EXPERIENCIA</span>
            </a>
          </div>
        </div>
      </div>

      {/* Escenario sticky del video arrancando frente al manifiesto y bajando a pantalla completa */}
      <div
        ref={trackRef}
        className={
          enableScrollExpand
            ? 'relative -mt-64 min-h-[195vh] w-full lg:-mt-72'
            : 'relative mt-10 px-6'
        }
      >
        <div
          className={
            enableScrollExpand
              ? 'pointer-events-none sticky top-0 z-10 flex h-[100svh] w-full flex-col items-center justify-center'
              : 'mx-auto flex w-full max-w-[1440px] flex-col justify-center'
          }
        >
          <div
            className={
              enableScrollExpand ? 'mx-auto w-[calc(100vw-2rem)]' : 'w-full'
            }
          >
            {/* Marcas de cuadrícula superiores */}
            <motion.div
              aria-hidden="true"
              style={{ opacity: enableScrollExpand ? chromeOpacity : 1 }}
              className="mb-2.5 flex items-center justify-between px-2 text-foreground/45"
            >
              {GRID_MARKERS.map((marker) => (
                <Plus
                  key={`top-${marker}`}
                  className="h-3.5 w-3.5"
                  strokeWidth={1.5}
                />
              ))}
            </motion.div>

            {/* Contenedor del video */}
            <motion.div
              style={
                enableScrollExpand
                  ? {
                      transformOrigin: '0% 0%',
                      scale: videoScale,
                      x: videoX,
                      y: videoY,
                      skewX: videoSkewX,
                      rotate: videoRotate,
                      clipPath: videoClipPath,
                    }
                  : undefined
              }
              className="pointer-events-auto relative aspect-[16/10] w-full overflow-hidden rounded-[28px] border border-border bg-card shadow-[var(--shadow-bento)] md:aspect-auto md:h-[calc(100svh-5rem)]"
            >
              <img
                src={EXPERIENCE_POSTER_SRC}
                alt="Flota ejecutiva Viajando ya llegando a estación"
                className="h-full w-full object-cover"
              />

              {!videoFailed && (
                <video
                  autoPlay
                  muted
                  loop
                  playsInline
                  poster={EXPERIENCE_POSTER_SRC}
                  onError={() => setVideoFailed(true)}
                  aria-label="Vista previa en bucle de la experiencia a bordo Viajando ya"
                  className="absolute inset-0 h-full w-full object-cover"
                >
                  <source src={EXPERIENCE_VIDEO_SRC} type="video/mp4" />
                </video>
              )}

              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#2F3E46]/70 via-[#2F3E46]/20 to-transparent"
              />

              <motion.div
                style={
                  enableScrollExpand
                    ? { opacity: chromeOpacity, scale: ctaScale }
                    : { opacity: 1, scale: 1 }
                }
                className="absolute inset-0 flex items-center justify-center p-4"
              >
                <Link
                  to="/buscar?clase=VIP+Diamante"
                  className="glass-island inline-flex items-center gap-3 rounded-full px-6 py-3 text-xs font-semibold tracking-[0.16em] text-foreground uppercase transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-card active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Play
                      className="h-3.5 w-3.5 translate-x-[0.5px] fill-current"
                      aria-hidden="true"
                    />
                  </span>
                  <span>VER EXPERIENCIA</span>
                </Link>
              </motion.div>
            </motion.div>

            {/* Marcas de cuadrícula inferiores */}
            <motion.div
              aria-hidden="true"
              style={{ opacity: enableScrollExpand ? chromeOpacity : 1 }}
              className="mt-2.5 flex items-center justify-between px-2 text-foreground/45"
            >
              {GRID_MARKERS.map((marker) => (
                <Plus
                  key={`bot-${marker}`}
                  className="h-3.5 w-3.5"
                  strokeWidth={1.5}
                />
              ))}
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  );
}
