import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { createPortal } from 'react-dom';

const EASE_SHOCKWAVE = [0.16, 1, 0.3, 1] as const;
const EASE_RESUME = [0.4, 0, 0.2, 1] as const;

interface TimeStopEffectProps {
  triggerSeq: number;
  resumeSeq: number;
  cancelSeq: number;
}

export function TimeStopEffect({
  triggerSeq,
  resumeSeq,
  cancelSeq,
}: TimeStopEffectProps) {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const [freezeKey, setFreezeKey] = useState<number | null>(null);
  const [resumeKey, setResumeKey] = useState<number | null>(null);

  useEffect(() => {
    if (cancelSeq === 0) return;
    const clearId = window.setTimeout(() => {
      setFreezeKey(null);
      setResumeKey(null);
    }, 0);
    return () => window.clearTimeout(clearId);
  }, [cancelSeq]);

  useEffect(() => {
    if (shouldReduceMotion || triggerSeq === 0) return;

    const showId = window.setTimeout(() => {
      setResumeKey(null);
      setFreezeKey(triggerSeq);
    }, 0);

    const hideId = window.setTimeout(() => {
      setFreezeKey((current) => (current === triggerSeq ? null : current));
    }, 760);

    return () => {
      window.clearTimeout(showId);
      window.clearTimeout(hideId);
    };
  }, [shouldReduceMotion, triggerSeq]);

  useEffect(() => {
    if (shouldReduceMotion || resumeSeq === 0) return;

    const showId = window.setTimeout(() => {
      setFreezeKey(null);
      setResumeKey(resumeSeq);
    }, 0);

    const hideId = window.setTimeout(() => {
      setResumeKey((current) => (current === resumeSeq ? null : current));
    }, 340);

    return () => {
      window.clearTimeout(showId);
      window.clearTimeout(hideId);
    };
  }, [resumeSeq, shouldReduceMotion]);

  if (shouldReduceMotion || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      aria-hidden="true"
      data-onboarding-portal="true"
      className="pointer-events-none fixed inset-0 z-[90] overflow-hidden"
    >
      <AnimatePresence>
        {freezeKey !== null && (
          <div key={`freeze-${freezeKey}`} className="absolute inset-0">
            {/* Onda radial compuesta en GPU (transform + opacity, sin backdrop-filter animado) */}
            <motion.div
              initial={{ scale: 0.08, opacity: 0.85 }}
              animate={{ scale: 2.8, opacity: [0.85, 0.72, 0.35, 0] }}
              transition={{
                scale: { duration: 0.56, ease: EASE_SHOCKWAVE },
                opacity: {
                  duration: 0.64,
                  times: [0, 0.38, 0.7, 1],
                  ease: 'easeOut',
                },
              }}
              className="absolute top-1/2 left-1/2 h-[max(100vw,100vh)] w-[max(100vw,100vh)] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle_at_center,rgba(139,92,246,0.22)_0%,rgba(56,189,248,0.18)_48%,rgba(15,23,42,0.42)_100%)] will-change-[transform,opacity]"
            />

            {/* Anillo energético principal (violeta / cian) */}
            <motion.div
              initial={{ scale: 0.06, opacity: 0.95 }}
              animate={{ scale: 2.75, opacity: 0 }}
              transition={{ duration: 0.6, ease: EASE_SHOCKWAVE }}
              className="absolute top-1/2 left-1/2 h-[min(78vw,78vh)] w-[min(78vw,78vh)] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-[#A78BFA]/90 shadow-[0_0_28px_6px_rgba(139,92,246,0.45)] will-change-[transform,opacity]"
            />

            {/* Segundo anillo armónico (dorado / amatista) con leve desfase */}
            <motion.div
              initial={{ scale: 0.04, opacity: 0.85 }}
              animate={{ scale: 2.35, opacity: 0 }}
              transition={{
                duration: 0.62,
                delay: 0.06,
                ease: EASE_SHOCKWAVE,
              }}
              className="absolute top-1/2 left-1/2 h-[min(74vw,74vh)] w-[min(74vw,74vh)] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#E2CFAF]/80 shadow-[0_0_22px_4px_rgba(56,189,248,0.35)] will-change-[transform,opacity]"
            />

            {/* Pulso radial en el instante de detención */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.45, 0] }}
              transition={{
                duration: 0.44,
                times: [0, 0.3, 1],
                ease: 'easeOut',
              }}
              className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.18)_0%,rgba(139,92,246,0.16)_42%,rgba(15,23,42,0.48)_100%)] will-change-[opacity]"
            />
          </div>
        )}

        {resumeKey !== null && (
          <div key={`resume-${resumeKey}`} className="absolute inset-0">
            {/* Onda inversa breve al reanudar el tiempo */}
            <motion.div
              initial={{ scale: 2.1, opacity: 0.55 }}
              animate={{ scale: 0.08, opacity: 0 }}
              transition={{ duration: 0.26, ease: EASE_RESUME }}
              className="absolute top-1/2 left-1/2 h-[min(72vw,72vh)] w-[min(72vw,72vh)] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#E2CFAF]/80 bg-[radial-gradient(circle_at_center,rgba(139,92,246,0.12)_0%,transparent_70%)] shadow-[0_0_20px_rgba(139,92,246,0.4)] will-change-[transform,opacity]"
            />
          </div>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  );
}
