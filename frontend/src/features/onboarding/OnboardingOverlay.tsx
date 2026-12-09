import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { createPortal } from 'react-dom';

import { Button } from '@/components/ui/button';
import { getLenis } from '@/lib/lenis';
import { cn } from '@/lib/utils';

import { useOnboardingStore } from './onboarding.store';
import { TOUR_CONFIGS } from './tour.steps';
import type { TourPlacement, TourStep } from './tour.types';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const SPOTLIGHT_PADDING = 10;
const SPOTLIGHT_RADIUS = 20;
const VIEWPORT_MARGIN = 16;
const CARD_GAP = 16;
const DEFAULT_CARD_HEIGHT = 310;

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface CutoutBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  height: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function findVisibleTarget(selector: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const nodes = document.querySelectorAll<HTMLElement>(selector);
  for (const node of nodes) {
    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    const rect = node.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return node;
    }
  }
  return null;
}

function computeCutout(
  rect: TargetRect | null,
  viewport: { width: number; height: number },
): CutoutBox | null {
  if (!rect) return null;
  const x1 = clamp(rect.left - SPOTLIGHT_PADDING, 0, viewport.width);
  const y1 = clamp(rect.top - SPOTLIGHT_PADDING, 0, viewport.height);
  const x2 = clamp(
    rect.left + rect.width + SPOTLIGHT_PADDING,
    0,
    viewport.width,
  );
  const y2 = clamp(
    rect.top + rect.height + SPOTLIGHT_PADDING,
    0,
    viewport.height,
  );
  const width = x2 - x1;
  const height = y2 - y1;
  if (width < 4 || height < 4) return null;
  return { x1, y1, x2, y2, width, height };
}

function isInsideOnboardingPortal(node: Node): boolean {
  const el =
    node.nodeType === Node.ELEMENT_NODE
      ? (node as Element)
      : node.parentElement;
  return Boolean(el?.closest('[data-onboarding-portal]'));
}

function computeCardPosition(
  cutout: CutoutBox | null,
  viewport: { width: number; height: number },
  cardHeight: number,
  placement: TourPlacement = 'auto',
): { top?: number; bottom?: number; left: number; width: number } {
  const width = Math.min(viewport.width - VIEWPORT_MARGIN * 2, 384);
  const effectiveHeight = Math.min(
    cardHeight,
    Math.max(180, viewport.height - VIEWPORT_MARGIN * 2),
  );

  if (!cutout) {
    return {
      top: Math.max(
        VIEWPORT_MARGIN,
        Math.round((viewport.height - effectiveHeight) / 2),
      ),
      left: Math.round((viewport.width - width) / 2),
      width,
    };
  }

  const isCompact = viewport.width < 640 || viewport.height < 540;
  if (isCompact) {
    const targetCenterY = cutout.y1 + cutout.height / 2;
    const left = Math.round((viewport.width - width) / 2);
    if (targetCenterY < viewport.height * 0.48) {
      return { bottom: VIEWPORT_MARGIN, left, width };
    }
    return { top: VIEWPORT_MARGIN, left, width };
  }

  const spaceBelow = viewport.height - cutout.y2 - VIEWPORT_MARGIN;
  const spaceAbove = cutout.y1 - VIEWPORT_MARGIN;

  const placeBelow =
    placement === 'top'
      ? spaceAbove < effectiveHeight && spaceBelow > spaceAbove
      : spaceBelow >= effectiveHeight || spaceBelow >= spaceAbove;

  const rawTop = placeBelow
    ? cutout.y2 + CARD_GAP
    : cutout.y1 - effectiveHeight - CARD_GAP;

  const top = clamp(
    rawTop,
    VIEWPORT_MARGIN,
    Math.max(VIEWPORT_MARGIN, viewport.height - effectiveHeight - VIEWPORT_MARGIN),
  );

  const preferredLeft = cutout.x1 + cutout.width / 2 - width / 2;
  const left = clamp(
    preferredLeft,
    VIEWPORT_MARGIN,
    Math.max(VIEWPORT_MARGIN, viewport.width - width - VIEWPORT_MARGIN),
  );

  return { top: Math.round(top), left: Math.round(left), width };
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const nodes = container.querySelectorAll<HTMLElement>(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  );
  return Array.from(nodes).filter((el) => {
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  });
}

export function OnboardingOverlay() {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const maskId = useId();
  const titleId = useId();
  const descId = useId();

  const activeRoute = useOnboardingStore((s) => s.activeRoute);
  const stepIndex = useOnboardingStore((s) => s.stepIndex);
  const nextStep = useOnboardingStore((s) => s.nextStep);
  const prevStep = useOnboardingStore((s) => s.prevStep);
  const skipTour = useOnboardingStore((s) => s.skipTour);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [cardHeight, setCardHeight] = useState(DEFAULT_CARD_HEIGHT);
  const [domVersion, setDomVersion] = useState(0);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window === 'undefined' ? 1280 : window.innerWidth,
    height: typeof window === 'undefined' ? 800 : window.innerHeight,
  }));

  const config = activeRoute ? TOUR_CONFIGS[activeRoute] : null;

  const visibleSteps = useMemo<readonly TourStep[]>(() => {
    if (!config) return [];
    // domVersion refresca la lista si un panel condicional aparece/desaparece.
    void domVersion;
    const filtered = config.steps.filter((step) => {
      if (!step.skipIfHidden) return true;
      return findVisibleTarget(step.selector) !== null;
    });
    return filtered.length > 0 ? filtered : config.steps;
  }, [config, domVersion]);

  const totalSteps = visibleSteps.length;
  const safeStepIndex = totalSteps > 0 ? Math.min(stepIndex, totalSteps - 1) : 0;
  const currentStep = visibleSteps[safeStepIndex] ?? null;
  const isFirst = safeStepIndex === 0;
  const isLast = safeStepIndex >= totalSteps - 1;

  const handleNext = useCallback(() => {
    nextStep(totalSteps);
  }, [nextStep, totalSteps]);

  const measureCurrentTarget = useCallback(() => {
    if (!currentStep) {
      setTargetRect(null);
      return null;
    }

    const node = findVisibleTarget(currentStep.selector);
    if (!node) {
      setTargetRect(null);
      return null;
    }

    const rect = node.getBoundingClientRect();
    const nextRect: TargetRect = {
      top: Math.round(rect.top),
      left: Math.round(rect.left),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
    setTargetRect((prev) =>
      prev &&
      prev.top === nextRect.top &&
      prev.left === nextRect.left &&
      prev.width === nextRect.width &&
      prev.height === nextRect.height
        ? prev
        : nextRect,
    );
    return node;
  }, [currentStep]);

  // Bloquea el scroll de la página mientras el tutorial está abierto (Lenis ignora overflow, hay que detenerlo).
  useEffect(() => {
    if (!activeRoute) return;
    document.body.style.overflow = 'hidden';
    getLenis()?.stop();
    return () => {
      document.body.style.overflow = 'auto';
      getLenis()?.start();
    };
  }, [activeRoute]);

  // Guardar y restaurar foco al abrir/cerrar el diálogo modal.
  useEffect(() => {
    if (!activeRoute) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const focusTimer = window.setTimeout(() => {
      cardRef.current?.focus({ preventScroll: true });
    }, 60);

    return () => {
      window.clearTimeout(focusTimer);
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && document.contains(prev)) {
        prev.focus({ preventScroll: true });
      }
    };
  }, [activeRoute]);

  // Medir la altura real de la tarjeta para evitar cortes en ventanas bajas.
  useEffect(() => {
    if (!activeRoute) return;
    const card = cardRef.current;
    if (!card || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry && entry.contentRect.height > 0) {
        setCardHeight(Math.ceil(entry.target.getBoundingClientRect().height));
      }
    });
    observer.observe(card);
    return () => observer.disconnect();
  }, [activeRoute, safeStepIndex]);

  // Seguir posición del objetivo ante scroll, resize, lazy routes y animaciones.
  useEffect(() => {
    if (!activeRoute || !currentStep) return;

    const updateAll = () => {
      setViewport((prev) =>
        prev.width === window.innerWidth && prev.height === window.innerHeight
          ? prev
          : { width: window.innerWidth, height: window.innerHeight },
      );
      measureCurrentTarget();
    };

    const node = findVisibleTarget(currentStep.selector);
    if (node) {
      const rect = node.getBoundingClientRect();
      const outOfComfortableView =
        rect.top < 88 || rect.bottom > window.innerHeight - 96;
      if (outOfComfortableView) {
        node.scrollIntoView({
          behavior: shouldReduceMotion ? 'auto' : 'smooth',
          block: 'center',
          inline: 'nearest',
        });
      }
    }

    let rafId = window.requestAnimationFrame(updateAll);
    const settleShort = window.setTimeout(updateAll, 360);
    const settleLong = window.setTimeout(updateAll, 720);

    const scheduleUpdate = () => {
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(updateAll);
    };

    let resizeObserver: ResizeObserver | null = null;
    if (node && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(scheduleUpdate);
      resizeObserver.observe(node);
    }

    let mutationRaf = 0;
    const mutationObserver = new MutationObserver((records) => {
      // Ignora mutaciones generadas por el propio tutorial o TimeStopEffect para evitar bucles de medición.
      const hasExternalMutation = records.some(
        (record) => !isInsideOnboardingPortal(record.target),
      );
      if (!hasExternalMutation || mutationRaf) return;
      mutationRaf = window.requestAnimationFrame(() => {
        mutationRaf = 0;
        setDomVersion((v) => v + 1);
        updateAll();
      });
    });
    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-tour'],
    });

    window.addEventListener('resize', scheduleUpdate);
    window.addEventListener('scroll', scheduleUpdate, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.cancelAnimationFrame(mutationRaf);
      window.clearTimeout(settleShort);
      window.clearTimeout(settleLong);
      resizeObserver?.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('scroll', scheduleUpdate, true);
    };
  }, [activeRoute, currentStep, measureCurrentTarget, shouldReduceMotion]);

  // Atajos de teclado + focus trap accesible dentro del diálogo.
  useEffect(() => {
    if (!activeRoute) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        skipTour();
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        handleNext();
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        prevStep();
        return;
      }
      if (event.key === 'Tab' && cardRef.current) {
        const focusables = getFocusableElements(cardRef.current);
        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (event.shiftKey) {
          if (active === first || !cardRef.current.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !cardRef.current.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeRoute, handleNext, prevStep, skipTour]);

  const cutout = useMemo(
    () => computeCutout(targetRect, viewport),
    [targetRect, viewport],
  );

  const cardPos = useMemo(
    () =>
      computeCardPosition(
        cutout,
        viewport,
        cardHeight,
        currentStep?.placement ?? 'auto',
      ),
    [cardHeight, currentStep?.placement, cutout, viewport],
  );

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <AnimatePresence>
      {activeRoute && config && currentStep && (
        <motion.div
          key="onboarding-overlay"
          data-onboarding-portal="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{
            duration: shouldReduceMotion ? 0.08 : 0.24,
            delay: shouldReduceMotion ? 0 : 0.14,
            ease: EASE_OUT,
          }}
          className="fixed inset-0 z-[80]"
        >
          {/* Veladura oscura con recorte redondeado SVG sobre el objetivo */}
          <svg
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 h-full w-full"
          >
            <defs>
              <mask id={maskId}>
                <rect x="0" y="0" width="100%" height="100%" fill="white" />
                {cutout && (
                  <rect
                    x={cutout.x1}
                    y={cutout.y1}
                    width={cutout.width}
                    height={cutout.height}
                    rx={SPOTLIGHT_RADIUS}
                    ry={SPOTLIGHT_RADIUS}
                    fill="black"
                  />
                )}
              </mask>
            </defs>
            <rect
              x="0"
              y="0"
              width="100%"
              height="100%"
              fill="rgba(15, 23, 28, 0.72)"
              mask={`url(#${maskId})`}
            />
          </svg>

          {/* Marco luminoso sincronizado con el recorte */}
          {cutout && (
            <motion.div
              aria-hidden="true"
              initial={false}
              animate={{
                x: cutout.x1,
                y: cutout.y1,
                width: cutout.width,
                height: cutout.height,
              }}
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { duration: 0.24, ease: EASE_OUT }
              }
              style={{ top: 0, left: 0, borderRadius: SPOTLIGHT_RADIUS }}
              className="pointer-events-none fixed border-2 border-[#A78BFA]/85 shadow-[0_0_0_4px_rgba(132,169,140,0.28),0_0_24px_rgba(139,92,246,0.34)] will-change-transform"
            />
          )}

          {/* Escudo transparente que bloquea clics accidentales sobre la página mientras el tutorial está abierto */}
          <div
            aria-hidden="true"
            className="pointer-events-auto fixed inset-0 z-[82]"
          />

          {/* Tarjeta flotante estable (no se desmonta al cambiar de paso para preservar el foco) */}
          <motion.div
            ref={cardRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descId}
            key="onboarding-dialog"
            initial={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 10, scale: 0.97 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              shouldReduceMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 6, scale: 0.98 }
            }
            transition={{
              duration: shouldReduceMotion ? 0.08 : 0.22,
              ease: EASE_OUT,
            }}
            style={{
              top: cardPos.top,
              bottom: cardPos.bottom,
              left: cardPos.left,
              width: cardPos.width,
            }}
            className="fixed z-[85] max-h-[calc(100svh-32px)] overflow-y-auto rounded-[24px] border border-border bg-card/98 p-5 text-card-foreground shadow-[0_24px_60px_-14px_rgba(15,23,28,0.52)] focus:outline-none"
          >
            {/* Encabezado: progreso con contraste AAA + botón siempre visible de saltar */}
            <div className="flex items-center justify-between gap-2">
              <span className="tabular-nums inline-flex items-center gap-1.5 rounded-full bg-[#E2EBE5] px-3 py-1 text-xs font-semibold text-[#223539] dark:bg-[#23343A] dark:text-[#DDE7DF]">
                <span>
                  Paso {safeStepIndex + 1} de {totalSteps}
                </span>
                <span aria-hidden="true" className="opacity-60">
                  ·
                </span>
                <span className="font-medium">{config.routeTitle}</span>
              </span>

              <button
                type="button"
                onClick={skipTour}
                className="inline-flex min-h-10 cursor-pointer items-center rounded-full px-3.5 text-xs font-semibold text-foreground/80 transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-muted hover:text-foreground active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Saltar tutorial
              </button>
            </div>

            {/* Contenido en lenguaje cotidiano */}
            <div className="mt-3 space-y-2">
              <h2
                id={titleId}
                className="font-display text-lg font-semibold leading-snug text-foreground"
              >
                {currentStep.title}
              </h2>
              <p
                id={descId}
                className="text-sm leading-relaxed text-muted-foreground"
              >
                {currentStep.description}
              </p>
            </div>

            {/* Indicador de puntos + controles táctiles amplios */}
            <div className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-4">
              <div aria-hidden="true" className="flex items-center gap-1.5">
                {visibleSteps.map((step, idx) => (
                  <span
                    key={step.id}
                    className={cn(
                      'h-2 rounded-full transition-[width,background-color] duration-200 ease-[var(--ease-out)]',
                      idx === safeStepIndex
                        ? 'w-6 bg-primary dark:bg-secondary'
                        : 'w-2 bg-border',
                    )}
                  />
                ))}
              </div>

              <div className="flex items-center gap-2">
                {!isFirst && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={prevStep}
                    className="min-h-10 px-3.5"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Anterior</span>
                  </Button>
                )}

                <Button
                  type="button"
                  size="sm"
                  onClick={handleNext}
                  className="min-h-10 border-transparent bg-[#354F52] px-4 text-white hover:bg-[#2F3E46] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
                >
                  <span>{isLast ? 'Entendido' : 'Siguiente'}</span>
                  {isLast ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  )}
                </Button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
