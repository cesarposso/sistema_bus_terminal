import { useEffect } from 'react';
import { CircleHelp } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useLocation } from 'react-router-dom';

import { OnboardingOverlay } from './OnboardingOverlay';
import { useOnboardingStore } from './onboarding.store';
import { TimeStopEffect } from './TimeStopEffect';
import { isTourRoute } from './tour.steps';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

interface OnboardingControllerProps {
  showIslands: boolean;
}

export function OnboardingController({
  showIslands,
}: OnboardingControllerProps) {
  const location = useLocation();
  const shouldReduceMotion = Boolean(useReducedMotion());
  const pathname = location.pathname;

  const activeRoute = useOnboardingStore((s) => s.activeRoute);
  const completedRoutes = useOnboardingStore((s) => s.completedRoutes);
  const skippedAll = useOnboardingStore((s) => s.skippedAll);
  const timeStopSeq = useOnboardingStore((s) => s.timeStopSeq);
  const resumeSeq = useOnboardingStore((s) => s.resumeSeq);
  const cancelSeq = useOnboardingStore((s) => s.cancelSeq);
  const buscarIntroReady = useOnboardingStore((s) => s.buscarIntroReady);
  const startTour = useOnboardingStore((s) => s.startTour);
  const closeWithoutSaving = useOnboardingStore((s) => s.closeWithoutSaving);

  const validRoute = isTourRoute(pathname) ? pathname : null;

  // Si el usuario cambia de ruta con un tutorial abierto, ciérralo al instante.
  useEffect(() => {
    if (activeRoute && activeRoute !== pathname) {
      closeWithoutSaving();
    }
  }, [activeRoute, closeWithoutSaving, pathname]);

  // Auto-inicio una sola vez por vista cuando terminan las intros/transiciones.
  useEffect(() => {
    if (!validRoute || !showIslands) return;
    if (skippedAll || completedRoutes[validRoute] || activeRoute !== null) {
      return;
    }
    if (validRoute === '/buscar' && !buscarIntroReady) {
      return;
    }

    const delayMs = shouldReduceMotion
      ? 100
      : validRoute === '/'
        ? 560
        : validRoute === '/buscar'
          ? 360
          : validRoute === '/asientos'
            ? 900
            : 740;

    const timerId = window.setTimeout(() => {
      const state = useOnboardingStore.getState();
      if (
        !state.skippedAll &&
        !state.completedRoutes[validRoute] &&
        state.activeRoute === null
      ) {
        state.startTour(validRoute);
      }
    }, delayMs);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [
    activeRoute,
    buscarIntroReady,
    completedRoutes,
    shouldReduceMotion,
    showIslands,
    skippedAll,
    validRoute,
  ]);

  const showHelpButton =
    showIslands && validRoute !== null && activeRoute === null;

  return (
    <>
      <TimeStopEffect
        triggerSeq={timeStopSeq}
        resumeSeq={resumeSeq}
        cancelSeq={cancelSeq}
      />
      <OnboardingOverlay />

      <AnimatePresence>
        {showHelpButton && validRoute && (
          <motion.button
            key="onboarding-help-trigger"
            type="button"
            onClick={() => startTour(validRoute)}
            aria-label="Abrir tutorial de esta página"
            title="Ver tutorial de esta página"
            initial={{
              opacity: 0,
              scale: shouldReduceMotion ? 1 : 0.92,
              y: shouldReduceMotion ? 0 : 8,
            }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{
              opacity: 0,
              scale: shouldReduceMotion ? 1 : 0.92,
              y: shouldReduceMotion ? 0 : 6,
            }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="glass-island fixed right-4 bottom-28 z-40 inline-flex min-h-10 cursor-pointer touch-manipulation items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-card/90 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:right-6 md:bottom-6"
          >
            <CircleHelp
              className="h-4 w-4 text-primary dark:text-secondary"
              aria-hidden="true"
            />
            <span>Tutorial</span>
          </motion.button>
        )}
      </AnimatePresence>
    </>
  );
}
