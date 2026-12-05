import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Calendar,
  ChevronDown,
  MapPin,
  Search,
  Users,
} from 'lucide-react';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import { useNavigate } from 'react-router-dom';

import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import { MagneticSurface } from '@/components/ui/magnetic-surface';
import { ScrambleText } from '@/components/ui/scramble-text';
import { getLocalDateIso } from '@/lib/date';
import {
  getDioramaFrameUrl,
  REVEAL_SCROLL_THRESHOLD,
  TOTAL_DIORAMA_FRAMES,
} from '@/lib/frames';
import { sanitizeLetters } from '@/lib/inputValidation';
import { initLenis } from '@/lib/lenis';
import { cn } from '@/lib/utils';
import { ciudadesMock } from '@/mocks/data/ciudades';
import { useUiStore } from '@/store/ui.store';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export function ScrollFrames() {
  const navigate = useNavigate();
  const shouldReduceMotion = useReducedMotion();

  const introComplete = useUiStore((state) => state.introComplete);
  const preloaderDone = useUiStore((state) => state.preloaderDone);
  const completeIntro = useUiStore((state) => state.completeIntro);

  const sectionRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imagesRef = useRef<(HTMLImageElement | null)[]>(
    Array.from({ length: TOTAL_DIORAMA_FRAMES }, () => null),
  );
  const currentFrameRef = useRef(1);
  const introCompleteRef = useRef(introComplete);
  introCompleteRef.current = introComplete;

  const hoyIso = getLocalDateIso(0);
  const mananaIso = getLocalDateIso(1);

  const [origen, setOrigen] = useState('Bogotá');
  const [destino, setDestino] = useState('Medellín');
  const [cityWarning, setCityWarning] = useState<string | null>(null);
  const [fecha, setFecha] = useState(hoyIso);
  const [pasajeros, setPasajeros] = useState(1);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end end'],
  });

  const lusionClipPath = useTransform(
    scrollYProgress,
    [0, 0.35],
    ['inset(5% 4% 5% 4% round 32px)', 'inset(0% 0% 0% 0% round 0px)'],
  );
  const lusionScale = useTransform(scrollYProgress, [0, 0.35], [0.985, 1]);

  const drawFrame = useCallback((frameNumber: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const index = Math.min(TOTAL_DIORAMA_FRAMES, Math.max(1, frameNumber)) - 1;
    let img = imagesRef.current[index];

    if (!img || !img.complete || img.naturalWidth === 0) {
      for (let offset = 1; offset < TOTAL_DIORAMA_FRAMES; offset++) {
        const back = imagesRef.current[index - offset];
        if (back?.complete && back.naturalWidth > 0) {
          img = back;
          break;
        }
        const forward = imagesRef.current[index + offset];
        if (forward?.complete && forward.naturalWidth > 0) {
          img = forward;
          break;
        }
      }
    }

    if (!img || !img.complete || img.naturalWidth === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;

    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const imgRatio = img.naturalWidth / img.naturalHeight;
    const boxRatio = width / height;
    let drawW: number;
    let drawH: number;
    let drawX = 0;
    let drawY = 0;

    if (imgRatio > boxRatio) {
      drawH = height;
      drawW = height * imgRatio;
      drawX = (width - drawW) / 2;
    } else {
      drawW = width;
      drawH = width / imgRatio;
      drawY = (height - drawH) / 2;
    }

    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, drawX, drawY, drawW, drawH);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadFrame = (frame: number, priority = false) => {
      const idx = frame - 1;
      if (imagesRef.current[idx]) return;
      const img = new Image();
      img.decoding = 'async';
      if (priority) {
        img.fetchPriority = 'high';
      }
      img.onload = () => {
        if (cancelled) return;
        if (
          frame === currentFrameRef.current ||
          (frame === 1 && currentFrameRef.current === 1) ||
          (frame === TOTAL_DIORAMA_FRAMES &&
            currentFrameRef.current === TOTAL_DIORAMA_FRAMES)
        ) {
          drawFrame(currentFrameRef.current);
        }
      };
      img.src = getDioramaFrameUrl(frame);
      imagesRef.current[idx] = img;
    };

    loadFrame(1, true);
    loadFrame(TOTAL_DIORAMA_FRAMES, true);

    if (shouldReduceMotion) {
      currentFrameRef.current = TOTAL_DIORAMA_FRAMES;
      completeIntro();
      drawFrame(TOTAL_DIORAMA_FRAMES);
      return () => {
        cancelled = true;
      };
    }

    let cursor = 2;
    const loadBatch = () => {
      if (cancelled) return;
      const batchEnd = Math.min(TOTAL_DIORAMA_FRAMES - 1, cursor + 14);
      for (; cursor <= batchEnd; cursor++) {
        loadFrame(cursor);
      }
      if (cursor < TOTAL_DIORAMA_FRAMES) {
        window.setTimeout(loadBatch, 55);
      }
    };
    const timerId = window.setTimeout(loadBatch, 30);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [completeIntro, drawFrame, shouldReduceMotion]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const observer = new ResizeObserver(() => {
      drawFrame(currentFrameRef.current);
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [drawFrame]);

  useEffect(() => {
    if (shouldReduceMotion) return;

    const { destroy } = initLenis();

    const unsubscribe = scrollYProgress.on('change', (progress) => {
      const nextFrame = Math.max(
        1,
        Math.min(
          TOTAL_DIORAMA_FRAMES,
          Math.round(1 + progress * (TOTAL_DIORAMA_FRAMES - 1)),
        ),
      );

      if (nextFrame !== currentFrameRef.current) {
        currentFrameRef.current = nextFrame;
        drawFrame(nextFrame);
      }

      if (progress >= REVEAL_SCROLL_THRESHOLD && !introCompleteRef.current) {
        completeIntro();
      }
    });

    return () => {
      unsubscribe();
      destroy();
    };
  }, [completeIntro, drawFrame, scrollYProgress, shouldReduceMotion]);

  const handleSkipIntro = () => {
    const section = sectionRef.current;
    if (section) {
      const targetY =
        section.offsetTop +
        Math.max(0, section.offsetHeight - window.innerHeight) *
          REVEAL_SCROLL_THRESHOLD;
      window.scrollTo({ top: targetY, behavior: 'auto' });
    }
    currentFrameRef.current = TOTAL_DIORAMA_FRAMES;
    drawFrame(TOTAL_DIORAMA_FRAMES);
    completeIntro();
  };

  const handleSwapCities = () => {
    setOrigen(destino);
    setDestino(origen);
  };

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const params = new URLSearchParams({
      origen: origen.trim(),
      destino: destino.trim(),
      fecha,
      pasajeros: String(pasajeros),
    });
    navigate(`/buscar?${params.toString()}`);
  };

  const showReveal = introComplete || Boolean(shouldReduceMotion);

  return (
    <section
      ref={sectionRef}
      aria-label="Recorrido de llegada del bus"
      className={
        shouldReduceMotion ? 'relative h-[100svh]' : 'relative h-[300vh]'
      }
    >
      <div className="sticky top-0 h-[100svh] w-full overflow-hidden bg-[#000000]">
        <motion.div
          style={
            shouldReduceMotion
              ? undefined
              : { clipPath: lusionClipPath, scale: lusionScale }
          }
          className="h-full w-full will-change-transform"
        >
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="block h-full w-full"
          />
        </motion.div>

        {/* Lienzo limpio: solo indicador minimalista de scroll y acceso discreto "Saltar intro" */}
        <AnimatePresence>
          {preloaderDone && !showReveal && (
            <motion.div
              key="clean-canvas-hints"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.24, ease: EASE_OUT }}
              className="pointer-events-none absolute inset-x-0 bottom-6 z-30 flex items-center justify-center px-6"
            >
              <div className="flex items-center gap-2 rounded-full border border-[#CAD2C5]/20 bg-[#000000]/55 px-4 py-2 text-xs text-[#CAD2C5] backdrop-blur-md">
                <span>Desliza para continuar</span>
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </div>

              <button
                type="button"
                onClick={handleSkipIntro}
                className="pointer-events-auto fixed right-6 bottom-6 cursor-pointer rounded-full border border-[#CAD2C5]/25 bg-[#000000]/60 px-3.5 py-2 text-xs font-medium text-[#CAD2C5] backdrop-blur-md transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[#354F52] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Saltar intro
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* UI Reveal: aparece 150ms después de las islas flotantes */}
        <AnimatePresence>
          {showReveal && (
            <motion.div
              key="hero-ui-reveal"
              initial={{
                opacity: 0,
                scale: shouldReduceMotion ? 1 : 0.96,
              }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{
                opacity: 0,
                scale: shouldReduceMotion ? 1 : 0.96,
              }}
              transition={{
                duration: 0.34,
                delay: shouldReduceMotion ? 0 : 0.15,
                ease: EASE_OUT,
              }}
              className="pointer-events-none absolute inset-0 flex items-end justify-center bg-gradient-to-t from-[#2F3E46]/88 via-[#2F3E46]/25 to-transparent px-4 pt-24 pb-24 sm:px-8 md:pb-12 md:pl-24"
            >
              <div className="pointer-events-auto mx-auto grid w-full max-w-5xl items-end gap-6 lg:grid-cols-[1.05fr_0.95fr]">
                <div className="space-y-3 text-white">
                  <ScrambleText
                    as="h1"
                    text="EXPLORA NUEVAS RUTAS"
                    trigger={showReveal}
                    className="font-display text-4xl font-bold tracking-tight text-balance sm:text-5xl lg:text-6xl"
                  />
                  <p className="max-w-lg text-sm text-[#CAD2C5] sm:text-base">
                    Reserva tus tiquetes intermunicipales con selección de
                    asientos en tiempo real desde la terminal.
                  </p>
                </div>

                <BentoCard
                  data-tour="home-search"
                  className="glass-island p-5 sm:p-6"
                >
                  <datalist id="ciudades-mer">
                    {ciudadesMock.map((ciudad) => (
                      <option key={ciudad.idCiudad} value={ciudad.nombre} />
                    ))}
                  </datalist>

                  <form onSubmit={handleSearch} className="space-y-3.5">
                    <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto_1fr]">
                      <label className="block space-y-1 text-xs font-medium text-foreground/85">
                        <span className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                          Origen
                        </span>
                        <input
                          list="ciudades-mer"
                          type="text"
                          value={origen}
                          onChange={(e) => {
                            const res = sanitizeLetters(e.target.value);
                            setOrigen(res.value);
                            setCityWarning(res.warning);
                          }}
                          placeholder="Ciudad de origen"
                          className="h-10 w-full rounded-sm border border-border bg-card/85 px-3 text-sm text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={handleSwapCities}
                        aria-label="Intercambiar origen y destino"
                        title="Intercambiar origen y destino"
                        className="mb-0.5 flex h-9 w-9 cursor-pointer items-center justify-center self-center rounded-full border border-border bg-card/80 text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-muted active:scale-[0.97] sm:self-end"
                      >
                        <ArrowLeftRight
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                      </button>

                      <label className="block space-y-1 text-xs font-medium text-foreground/85">
                        <span className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                          Destino
                        </span>
                        <input
                          list="ciudades-mer"
                          type="text"
                          value={destino}
                          onChange={(e) => {
                            const res = sanitizeLetters(e.target.value);
                            setDestino(res.value);
                            setCityWarning(res.warning);
                          }}
                          placeholder="Ciudad de destino"
                          className="h-10 w-full rounded-sm border border-border bg-card/85 px-3 text-sm text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                      </label>
                    </div>
                    {cityWarning && (
                      <p
                        role="alert"
                        className="text-xs font-medium text-rose-700 dark:text-rose-300"
                      >
                        {cityWarning}
                      </p>
                    )}

                    <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-xs font-medium text-foreground/85">
                            <Calendar
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Fecha de salida
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setFecha(hoyIso)}
                              className={cn(
                                'cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150',
                                fecha === hoyIso
                                  ? 'bg-primary text-primary-foreground'
                                  : 'bg-muted/80 text-foreground/80 hover:bg-muted',
                              )}
                            >
                              Hoy
                            </button>
                            <button
                              type="button"
                              onClick={() => setFecha(mananaIso)}
                              className={cn(
                                'cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150',
                                fecha === mananaIso
                                  ? 'bg-primary text-primary-foreground'
                                  : 'bg-muted/80 text-foreground/80 hover:bg-muted',
                              )}
                            >
                              Mañana
                            </button>
                          </div>
                        </div>
                        <input
                          type="date"
                          aria-label="Fecha de salida"
                          value={fecha}
                          onChange={(e) => setFecha(e.target.value)}
                          className="tabular-nums h-10 w-full rounded-sm border border-border bg-card/85 px-3 text-sm text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <span className="flex items-center gap-1.5 text-xs font-medium text-foreground/85">
                          <Users className="h-3.5 w-3.5" aria-hidden="true" />
                          Pasajeros
                        </span>
                        <div className="flex h-10 items-center justify-between gap-2 rounded-sm border border-border bg-card/85 px-2">
                          <button
                            type="button"
                            aria-label="Reducir pasajeros"
                            onClick={() =>
                              setPasajeros((p) => Math.max(1, p - 1))
                            }
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-sm font-semibold hover:bg-muted active:scale-[0.97]"
                          >
                            −
                          </button>
                          <span className="tabular-nums min-w-[2ch] text-center text-sm font-semibold">
                            {pasajeros}
                          </span>
                          <button
                            type="button"
                            aria-label="Aumentar pasajeros"
                            onClick={() =>
                              setPasajeros((p) => Math.min(6, p + 1))
                            }
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-sm font-semibold hover:bg-muted active:scale-[0.97]"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>

                    <MagneticSurface>
                      <Button
                        type="submit"
                        className="h-11 w-full border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
                      >
                        <Search className="h-4 w-4" aria-hidden="true" />
                        <span>Buscar horarios disponibles</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </MagneticSurface>
                  </form>
                </BentoCard>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
