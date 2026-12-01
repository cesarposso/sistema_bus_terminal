import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

import { getDioramaFrameUrl, TOTAL_DIORAMA_FRAMES } from '@/lib/frames';
import { useUiStore } from '@/store/ui.store';

const PRELOAD_COUNT = 24;
const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export function PreloaderIntro() {
  const shouldReduceMotion = useReducedMotion();
  const preloaderDone = useUiStore((state) => state.preloaderDone);
  const finishPreloader = useUiStore((state) => state.finishPreloader);

  const [phase, setPhase] = useState<'loading' | 'morph'>('loading');

  const barRef = useRef<HTMLDivElement | null>(null);
  const percentRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (preloaderDone) return;

    if (shouldReduceMotion) {
      finishPreloader();
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    let cancelled = false;
    let loaded = 0;
    const targets = [
      ...Array.from({ length: PRELOAD_COUNT }, (_, i) => i + 1),
      TOTAL_DIORAMA_FRAMES,
    ];
    const total = targets.length;
    const startTime = performance.now();
    const minDuration = 950;
    let morphStarted = false;
    let finishTimer = 0;

    const triggerMorph = () => {
      if (cancelled || morphStarted) return;
      morphStarted = true;
      if (barRef.current) {
        barRef.current.style.transform = 'scaleX(1)';
      }
      if (percentRef.current) {
        percentRef.current.textContent = '100%';
      }
      setPhase('morph');
      finishTimer = window.setTimeout(() => {
        if (!cancelled) {
          finishPreloader();
        }
      }, 480);
    };

    const updateProgress = () => {
      if (cancelled || morphStarted) return;
      const assetRatio = loaded / total;
      const elapsedRatio = Math.min(
        1,
        (performance.now() - startTime) / minDuration,
      );
      const displayRatio = Math.min(assetRatio, elapsedRatio);
      const pct = Math.round(displayRatio * 100);

      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${Math.max(0.04, displayRatio)})`;
      }
      if (percentRef.current) {
        percentRef.current.textContent = `${pct}%`;
      }

      if (assetRatio >= 1 && elapsedRatio >= 1) {
        triggerMorph();
      } else {
        window.requestAnimationFrame(updateProgress);
      }
    };

    targets.forEach((frameNumber) => {
      const img = new Image();
      const markDone = () => {
        loaded += 1;
      };
      img.onload = markDone;
      img.onerror = markDone;
      img.src = getDioramaFrameUrl(frameNumber);
    });

    const rafId = window.requestAnimationFrame(updateProgress);
    const safetyTimer = window.setTimeout(triggerMorph, 2200);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(safetyTimer);
      window.clearTimeout(finishTimer);
      document.body.style.overflow = previousOverflow;
    };
  }, [finishPreloader, preloaderDone, shouldReduceMotion]);

  return (
    <AnimatePresence>
      {!preloaderDone && (
        <motion.div
          key="preloader-curtain"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.42, ease: EASE_OUT }}
          role="status"
          aria-live="polite"
          aria-label="Cargando experiencia Viajando ya"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#000000] px-6 text-[#CAD2C5]"
        >
          {phase === 'loading' ? (
            <div className="flex w-full max-w-xs flex-col items-center gap-4">
              <div className="flex w-full items-center justify-between text-xs tracking-wider text-[#84A98C] uppercase">
                <span>Viajando ya</span>
                <span ref={percentRef} className="tabular-nums font-medium">
                  0%
                </span>
              </div>
              <div className="h-[3px] w-full overflow-hidden rounded-full bg-[#2F3E46]">
                <div
                  ref={barRef}
                  style={{ transform: 'scaleX(0.04)' }}
                  className="h-full w-full origin-left rounded-full bg-[#52796F] will-change-transform"
                />
              </div>
            </div>
          ) : (
            <motion.div
              layoutId="brand-logo"
              transition={{ type: 'spring', stiffness: 260, damping: 28, mass: 0.9 }}
              className="flex items-center gap-3 rounded-full border border-[#CAD2C5]/20 bg-[#354F52]/80 py-2 pr-5 pl-2 text-[#CAD2C5]"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#52796F]">
                <img
                  src="/logo-viajando-ya.png"
                  alt=""
                  aria-hidden="true"
                  className="h-5 w-5 object-contain brightness-0 invert"
                />
              </span>
              <motion.span
                initial={{ clipPath: 'inset(0 100% 0 0)', opacity: 0.4 }}
                animate={{ clipPath: 'inset(0 0% 0 0)', opacity: 1 }}
                transition={{ duration: 0.36, ease: EASE_OUT }}
                className="font-display text-base font-bold tracking-tight"
              >
                Viajando ya
              </motion.span>
            </motion.div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
