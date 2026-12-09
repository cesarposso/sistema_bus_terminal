import {
  type FormEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowLeftRight,
  Calendar,
  ChevronDown,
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
import {
  CitySelectPopover,
  DatePickerPopover,
} from '@/components/ui/popover-dropdown';
import { ScrambleText } from '@/components/ui/scramble-text';
import { useOnboardingStore } from '@/features/onboarding/onboarding.store';
import { useCiudades } from '@/hooks/useViajes';
import { getLocalDateIso } from '@/lib/date';
import {
  getDioramaFrameUrl,
  REVEAL_SCROLL_THRESHOLD,
  TOTAL_DIORAMA_FRAMES,
} from '@/lib/frames';
import { getLenis, initLenis } from '@/lib/lenis';
import { cn } from '@/lib/utils';
import { useUiStore } from '@/store/ui.store';

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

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

  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(max-width: 767px)').matches;
  });
  const isMobileRef = useRef(isMobile);
  isMobileRef.current = isMobile;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const hoyIso = getLocalDateIso(0);
  const mananaIso = getLocalDateIso(1);
  const { data: ciudadesApi } = useCiudades();
  const ciudades = useMemo(() => ciudadesApi ?? [], [ciudadesApi]);

  const [origen, setOrigen] = useState('Bogotá');
  const [destino, setDestino] = useState('Medellín');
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
    let batchTimer = 0;
    const loadBatch = () => {
      if (cancelled) return;
      // En celular, si el intro ya terminó, no hace falta seguir decodificando fotogramas intermedios.
      if (isMobileRef.current && introCompleteRef.current) return;
      // Pausa la decodificación en segundo plano mientras el tutorial está abierto.
      if (useOnboardingStore.getState().activeRoute !== null) {
        batchTimer = window.setTimeout(loadBatch, 250);
        return;
      }
      const batchEnd = Math.min(TOTAL_DIORAMA_FRAMES - 1, cursor + 14);
      for (; cursor <= batchEnd; cursor++) {
        loadFrame(cursor);
      }
      if (cursor < TOTAL_DIORAMA_FRAMES) {
        batchTimer = window.setTimeout(loadBatch, 55);
      }
    };
    batchTimer = window.setTimeout(loadBatch, 30);

    return () => {
      cancelled = true;
      window.clearTimeout(batchTimer);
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
      if (isMobileRef.current && introCompleteRef.current) {
        return;
      }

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

  const showReveal = introComplete || Boolean(shouldReduceMotion);
  const isMobileLocked = isMobile && showReveal;
  const wasMobileLockedRef = useRef(isMobileLocked);

  // Al terminar la animación en celular, fija el fotograma final y colapsa la pista de 300vh a 100svh sin salto visual.
  useLayoutEffect(() => {
    const justLocked = isMobileLocked && !wasMobileLockedRef.current;
    wasMobileLockedRef.current = isMobileLocked;

    if (!isMobileLocked) return;

    currentFrameRef.current = TOTAL_DIORAMA_FRAMES;
    drawFrame(TOTAL_DIORAMA_FRAMES);

    if (justLocked) {
      getLenis()?.scrollTo(0, { immediate: true, force: true });
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [drawFrame, isMobileLocked]);

  const handleSkipIntro = () => {
    currentFrameRef.current = TOTAL_DIORAMA_FRAMES;
    drawFrame(TOTAL_DIORAMA_FRAMES);
    if (!isMobileRef.current) {
      const section = sectionRef.current;
      if (section) {
        const targetY =
          section.offsetTop +
          Math.max(0, section.offsetHeight - window.innerHeight) *
            REVEAL_SCROLL_THRESHOLD;
        window.scrollTo({ top: targetY, behavior: 'auto' });
      }
    }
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

  return (
    <section
      ref={sectionRef}
      aria-label="Recorrido de llegada del bus"
      className={
        shouldReduceMotion || isMobileLocked
          ? 'relative min-h-[100svh]'
          : 'relative h-[300vh]'
      }
    >
      <div
        className={
          isMobileLocked
            ? 'relative min-h-[100svh] w-full overflow-hidden bg-[#000000]'
            : 'sticky top-0 h-[100svh] w-full overflow-hidden bg-[#000000]'
        }
      >
        <motion.div
          style={
            shouldReduceMotion || isMobileLocked
              ? undefined
              : { clipPath: lusionClipPath, scale: lusionScale }
          }
          className={
            isMobileLocked
              ? 'pointer-events-none absolute inset-0 h-full w-full'
              : 'h-full w-full will-change-transform'
          }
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
              className="pointer-events-none absolute inset-x-0 bottom-6 z-30 flex items-center justify-between gap-2 px-4 sm:justify-center sm:px-6"
            >
              <div className="flex items-center gap-2 rounded-full border border-[#CAD2C5]/20 bg-[#000000]/55 px-3.5 py-2 text-xs text-[#CAD2C5] backdrop-blur-md sm:px-4">
                <span>Desliza para continuar</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </div>

              <button
                type="button"
                onClick={handleSkipIntro}
                className="pointer-events-auto shrink-0 cursor-pointer rounded-full border border-[#CAD2C5]/25 bg-[#000000]/60 px-3.5 py-2 text-xs font-medium text-[#CAD2C5] backdrop-blur-md transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[#354F52] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:fixed sm:right-6 sm:bottom-6"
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
              className={
                isMobileLocked
                  ? 'relative z-10 flex min-h-[100svh] items-center justify-center bg-gradient-to-t from-[#2F3E46]/88 via-[#2F3E46]/25 to-transparent px-4 pt-[104px] pb-28 sm:px-8'
                  : 'pointer-events-auto absolute inset-0 flex items-start justify-center overflow-x-hidden overflow-y-auto bg-gradient-to-t from-[#2F3E46]/88 via-[#2F3E46]/25 to-transparent px-4 pt-[104px] pb-24 sm:px-8 lg:pointer-events-none lg:items-end lg:overflow-visible lg:pt-24 md:pb-12 md:pl-24'
              }
            >
              <div className="pointer-events-auto mx-auto my-auto grid w-full max-w-5xl grid-cols-1 items-end gap-4 sm:gap-6 lg:my-0 lg:grid-cols-[1.05fr_0.95fr]">
                <div className="min-w-0 space-y-3 text-white">
                  <ScrambleText
                    as="h1"
                    text="VIAJA ENTRE CIUDADES DE COLOMBIA"
                    trigger={showReveal}
                    className="font-display text-2xl font-bold leading-[1.05] tracking-tight text-balance sm:text-4xl lg:text-6xl"
                  />
                  <p className="max-w-lg text-sm leading-relaxed text-[#E4EAE5]/90 sm:text-base">
                    Consulta salidas activas, elige tu silla en el mapa y recibe
                    tu pasabordo digital con código QR.
                  </p>
                </div>

                <BentoCard
                  data-tour="home-search"
                  className="glass-island min-w-0 p-4 sm:p-6"
                >
                  <form onSubmit={handleSearch} className="space-y-3 sm:space-y-3.5">
                    <div className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
                      <CitySelectPopover
                        id="hero-origen"
                        label="Origen"
                        placeholder="Ciudad de origen"
                        value={origen}
                        cities={ciudades}
                        onChange={setOrigen}
                      />

                      <button
                        type="button"
                        onClick={handleSwapCities}
                        aria-label="Intercambiar origen y destino"
                        title="Intercambiar origen y destino"
                        className="mb-0.5 flex h-9 w-9 cursor-pointer items-center justify-center self-center justify-self-center rounded-full border border-border bg-card/80 text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-muted active:scale-[0.97] sm:self-end"
                      >
                        <ArrowLeftRight
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                      </button>

                      <CitySelectPopover
                        id="hero-destino"
                        label="Destino"
                        placeholder="Ciudad de destino"
                        value={destino}
                        cities={ciudades}
                        onChange={setDestino}
                      />
                    </div>

                    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-xs font-medium text-foreground/85">
                            <Calendar
                              className="h-4 w-4 text-muted-foreground"
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                            Fecha de salida
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setFecha(hoyIso)}
                              className={cn(
                                'cursor-pointer rounded-sm px-2.5 py-0.5 text-xs font-medium transition-colors duration-150',
                                fecha === hoyIso
                                  ? 'bg-primary text-primary-foreground'
                                  : 'bg-muted text-muted-foreground hover:text-foreground',
                              )}
                            >
                              Hoy
                            </button>
                            <button
                              type="button"
                              onClick={() => setFecha(mananaIso)}
                              className={cn(
                                'cursor-pointer rounded-sm px-2.5 py-0.5 text-xs font-medium transition-colors duration-150',
                                fecha === mananaIso
                                  ? 'bg-primary text-primary-foreground'
                                  : 'bg-muted text-muted-foreground hover:text-foreground',
                              )}
                            >
                              Mañana
                            </button>
                          </div>
                        </div>
                        <DatePickerPopover
                          id="hero-fecha"
                          ariaLabel="Fecha de salida"
                          value={fecha}
                          minDate={hoyIso}
                          onChange={setFecha}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <span className="flex items-center gap-1.5 text-xs font-medium text-foreground/85">
                          <Users
                            className="h-4 w-4 text-muted-foreground"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          Pasajeros
                        </span>
                        <div className="flex h-10 items-center justify-between gap-2 rounded-sm border border-border bg-card px-2">
                          <button
                            type="button"
                            aria-label="Reducir pasajeros"
                            onClick={() =>
                              setPasajeros((p) => Math.max(1, p - 1))
                            }
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm text-sm font-medium hover:bg-muted active:scale-[0.97]"
                          >
                            −
                          </button>
                          <span className="tabular-nums min-w-[2ch] text-center text-sm font-medium">
                            {pasajeros}
                          </span>
                          <button
                            type="button"
                            aria-label="Aumentar pasajeros"
                            onClick={() =>
                              setPasajeros((p) => Math.min(5, p + 1))
                            }
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm text-sm font-medium hover:bg-muted active:scale-[0.97]"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>

                    <MagneticSurface>
                      <Button
                        type="submit"
                        className="h-11 w-full border-transparent bg-[#9B7240] px-4 text-sm text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
                      >
                        <Search
                          className="h-4 w-4 shrink-0"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span>Buscar horarios disponibles</span>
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
