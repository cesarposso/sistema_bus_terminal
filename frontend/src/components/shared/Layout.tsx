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
import { TopPillNav } from '@/components/shared/TopPillNav';
import { cn } from '@/lib/utils';
import { applyThemeClass, useUiStore } from '@/store/ui.store';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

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

  useEffect(() => {
    applyThemeClass(theme);
  }, [theme]);

  const isHome = location.pathname === '/';
  const showIslands =
    preloaderDone && (!isHome || introComplete || Boolean(shouldReduceMotion));

  return (
    <LayoutGroup id="brand-intro">
      <div className="min-h-screen bg-background text-foreground">
        <PreloaderIntro />
        {preloaderDone && <BrandLogo />}
        <TopPillNav visible={showIslands} />
        <LeftDock visible={showIslands} />

        <AnimatePresence mode="wait" initial={false}>
          <motion.main
            key={location.pathname}
            initial={{
              opacity: 0,
              scale: shouldReduceMotion ? 1 : 0.98,
            }}
            animate={{
              opacity: 1,
              scale: 1,
              transition: { duration: 0.24, ease: EASE_OUT },
            }}
            exit={{
              opacity: 0,
              scale: shouldReduceMotion ? 1 : 0.96,
              transition: { duration: 0.18, ease: EASE_OUT },
            }}
            className={cn(
              'min-h-screen',
              !isHome &&
                'mx-auto max-w-6xl px-4 pt-24 pb-24 sm:px-6 md:pb-12 md:pl-24',
            )}
          >
            <FrozenOutlet />
          </motion.main>
        </AnimatePresence>
      </div>
    </LayoutGroup>
  );
}
