import { Suspense, useEffect, useState } from 'react';
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useReducedMotion,
} from 'motion/react';
import { useLocation, useOutlet } from 'react-router-dom';

import { BrandLogo } from '@/components/shared/BrandLogo';
import { LeftDock } from '@/components/shared/LeftDock';
import { PreloaderIntro } from '@/components/shared/PreloaderIntro';
import {
  type BackdropAccent,
  RoamingBusBackdrop,
} from '@/components/shared/RoamingBusBackdrop';
import { TopPillNav } from '@/components/shared/TopPillNav';
import { OnboardingController } from '@/features/onboarding/OnboardingController';
import { cn } from '@/lib/utils';
import { applyThemeClass, useUiStore } from '@/store/ui.store';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const;

const ROUTE_LABELS: Record<string, string> = {
  '/': 'Inicio',
  '/buscar': 'Horarios y rutas',
  '/asientos': 'Selección de asientos',
  '/compra': 'Datos de compra',
  '/pago': 'Pasarela de pago',
  '/confirmacion': 'Mis tiquetes',
  '/login': 'Acceso',
  '/restablecer': 'Restablecer contraseña',
  '/panel': 'Panel operativo',
};

const BACKDROP_ACCENT_BY_PATH: Record<string, BackdropAccent> = {
  '/buscar': 'buscar',
  '/asientos': 'asientos',
  '/compra': 'compra',
  '/pago': 'pago',
  '/confirmacion': 'tickets',
  '/login': 'login',
  '/restablecer': 'restablecer',
  '/panel': 'panel',
};

function RouteFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[40vh] items-center justify-center text-sm text-muted-foreground"
    >
      Cargando vista...
    </div>
  );
}

function FrozenOutlet() {
  const outlet = useOutlet();
  const [frozen] = useState(outlet);
  return <Suspense fallback={<RouteFallback />}>{frozen}</Suspense>;
}

export function Layout() {
  const location = useLocation();
  const shouldReduceMotion = useReducedMotion();
  const theme = useUiStore((state) => state.theme);
  const preloaderDone = useUiStore((state) => state.preloaderDone);
  const introComplete = useUiStore((state) => state.introComplete);

  const [prevPath, setPrevPath] = useState(location.pathname);
  const [transitionId, setTransitionId] = useState(0);
  if (location.pathname !== prevPath) {
    setPrevPath(location.pathname);
    setTransitionId((id) => id + 1);
  }

  useEffect(() => {
    applyThemeClass(theme);
  }, [theme]);

  useEffect(() => {
    if (!location.hash) {
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    const targetId = location.hash.slice(1);
    if (!targetId) return;
    const scrollToHash = () => {
      const target = document.getElementById(targetId);
      if (target) {
        target.scrollIntoView({
          behavior: shouldReduceMotion ? 'auto' : 'smooth',
          block: 'start',
        });
      }
    };
    const raf = window.requestAnimationFrame(() => {
      scrollToHash();
      window.setTimeout(scrollToHash, 260);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [location.pathname, location.hash, shouldReduceMotion]);

  const normalizedPath = location.pathname.replace(/\/+$/, '') || '/';
  const isHome = normalizedPath === '/';
  const skipRouteVeil =
    normalizedPath === '/buscar' || location.hash === '#servicios';
  const showIslands =
    preloaderDone && (!isHome || introComplete || Boolean(shouldReduceMotion));
  const routeLabel = ROUTE_LABELS[normalizedPath] ?? 'Viajando ya';
  const backdropAccent: BackdropAccent =
    BACKDROP_ACCENT_BY_PATH[normalizedPath] ?? 'default';

  return (
    <LayoutGroup id="brand-intro">
      <div className="relative isolate min-h-screen bg-background text-foreground">
        {!isHome && <RoamingBusBackdrop accent={backdropAccent} />}
        <PreloaderIntro />
        {preloaderDone && <BrandLogo />}
        <TopPillNav visible={showIslands} />
        <LeftDock visible={showIslands} />
        <OnboardingController showIslands={showIslands} />

        {/* Cortina intermedia breve al cambiar entre rutas (omitida en servicios y /buscar) */}
        {transitionId > 0 && !shouldReduceMotion && !skipRouteVeil && (
          <motion.div
            key={`route-veil-${transitionId}`}
            aria-hidden="true"
            initial={{ y: '100%' }}
            animate={{ y: ['100%', '0%', '0%', '-100%'] }}
            transition={{
              duration: 0.38,
              times: [0, 0.42, 0.56, 1],
              ease: EASE_IN_OUT,
            }}
            className="pointer-events-none fixed inset-0 z-[55] flex items-center justify-center bg-[#2F3E46]/92 backdrop-blur-md will-change-transform dark:bg-[#1B2428]/95"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: [0, 1, 1, 0], scale: [0.95, 1, 1, 0.96] }}
              transition={{
                duration: 0.38,
                times: [0, 0.36, 0.62, 1],
                ease: EASE_OUT,
              }}
              className="flex items-center gap-2.5 rounded-sm border border-[#CAD2C5]/25 bg-[#354F52]/85 px-4 py-2 text-xs font-medium text-[#CAD2C5] shadow-xl"
            >
              <img
                src="/logo-viajando-ya.png"
                alt=""
                aria-hidden="true"
                className="h-4 w-4 object-contain brightness-0 invert"
              />
              <span>Viajando ya</span>
              <span className="text-[#84A98C]/70" aria-hidden="true">
                ·
              </span>
              <span className="text-white">{routeLabel}</span>
            </motion.div>
          </motion.div>
        )}

        <AnimatePresence mode="wait" initial={false}>
          <motion.main
            key={location.pathname}
            initial={{
              opacity: 0,
              scale: shouldReduceMotion ? 1 : 0.98,
              y: shouldReduceMotion ? 0 : 8,
            }}
            animate={{
              opacity: 1,
              scale: 1,
              y: 0,
              transition: { duration: 0.24, ease: EASE_OUT },
            }}
            exit={{
              opacity: 0,
              scale: shouldReduceMotion ? 1 : 0.96,
              transition: { duration: 0.18, ease: EASE_OUT },
            }}
            className={cn(
              'relative z-10 min-h-screen',
              !isHome &&
                'mx-auto max-w-6xl px-4 pt-28 pb-28 sm:px-6 lg:pt-24 md:pb-12 md:pl-24',
            )}
          >
            <FrozenOutlet />
          </motion.main>
        </AnimatePresence>
      </div>
    </LayoutGroup>
  );
}
