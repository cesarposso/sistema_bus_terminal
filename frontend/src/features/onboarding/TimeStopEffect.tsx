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
      className="pointer-events-none fixed inset-0 z-[90] overflow-hidden"
    >
      <AnimatePresence>
        {freezeKey !== null && (
          <div key={`freeze-${freezeKey}`} className="absolute inset-0">
            {/* Onda esférica de inversión cromática estilo Star Platinum: The World */}
            <motion.div
              initial={{
                clipPath: 'circle(0% at 50% 50%)',
                opacity: 1,
              }}
              animate={{
                clipPath: 'circle(155% at 50% 50%)',
                opacity: [1, 1, 0.88, 0],
              }}
              transition={{
                clipPath: { duration: 0.62, ease: EASE_SHOCKWAVE },
                opacity: {
                  duration: 0.72,
                  times: [0, 0.42, 0.68, 1],
                  ease: 'easeOut',
                },
              }}
              style={{
                backdropFilter:
                  'invert(0.92) hue-rotate(195deg) saturate(1.85) contrast(1.16)',
                WebkitBackdropFilter:
                  'invert(0.92) hue-rotate(195deg) saturate(1.85) contrast(1.16)',
              }}
              className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(139,92,246,0.12)_0%,rgba(56,189,248,0.16)_52%,rgba(15,23,42,0.34)_100%)] will-change-[clip-path,opacity]"
            />

            {/* Anillo energético principal (violeta / cian) */}
            <motion.div
              initial={{ scale: 0.06, opacity: 0.95 }}
              animate={{ scale: 2.75, opacity: 0 }}
              transition={{ duration: 0.64, ease: EASE_SHOCKWAVE }}
              className="absolute top-1/2 left-1/2 h-[min(78vw,78vh)] w-[min(78vw,78vh)] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-[#A78BFA]/90 shadow-[0_0_42px_10px_rgba(139,92,246,0.55),inset_0_0_28px_rgba(56,189,248,0.45)] will-change-transform"
            />

            {/* Segundo anillo armónico (dorado / amatista) con leve desfase */}
            <motion.div
              initial={{ scale: 0.04, opacity: 0.85 }}
              animate={{ scale: 2.35, opacity: 0 }}
              transition={{
                duration: 0.66,
                delay: 0.07,
                ease: EASE_SHOCKWAVE,
              }}
              className="absolute top-1/2 left-1/2 h-[min(74vw,74vh)] w-[min(74vw,74vh)] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#E2CFAF]/80 shadow-[0_0_30px_6px_rgba(56,189,248,0.4)] will-change-transform"
            />

            {/* Pulso radial en el instante de detención */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.55, 0] }}
              transition={{
                duration: 0.48,
                times: [0, 0.3, 1],
                ease: 'easeOut',
              }}
              className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.22)_0%,rgba(139,92,246,0.18)_42%,rgba(15,23,42,0.55)_100%)]"
            />
          </div>
        )}

        {resumeKey !== null && (
          <div key={`resume-${resumeKey}`} className="absolute inset-0">
            {/* Onda inversa breve al reanudar el tiempo */}
            <motion.div
              initial={{
                clipPath: 'circle(135% at 50% 50%)',
                opacity: 0.65,
              }}
              animate={{
                clipPath: 'circle(0% at 50% 50%)',
                opacity: 0,
              }}
              transition={{ duration: 0.28, ease: EASE_RESUME }}
              style={{
                backdropFilter: 'invert(0.4) hue-rotate(150deg) saturate(1.35)',
                WebkitBackdropFilter:
                  'invert(0.4) hue-rotate(150deg) saturate(1.35)',
              }}
              className="absolute inset-0 will-change-[clip-path,opacity]"
            />

            <motion.div
              initial={{ scale: 2.1, opacity: 0.65 }}
              animate={{ scale: 0.08, opacity: 0 }}
              transition={{ duration: 0.28, ease: EASE_RESUME }}
              className="absolute top-1/2 left-1/2 h-[min(72vw,72vh)] w-[min(72vw,72vh)] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#E2CFAF]/80 shadow-[0_0_24px_rgba(139,92,246,0.45)] will-change-transform"
            />
          </div>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  );
}
