import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { createPortal } from 'react-dom';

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
            {/* Onda radial sobria dentro de la paleta salvia/pizarra de la marca */}
            <motion.div
              initial={{ scale: 0.1, opacity: 0.55 }}
              animate={{ scale: 2.6, opacity: 0 }}
              transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
              className="absolute top-1/2 left-1/2 h-[min(78vw,78vh)] w-[min(78vw,78vh)] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#84A98C]/75 will-change-[transform,opacity]"
            />

            <motion.div
              initial={{ scale: 0.06, opacity: 0.45 }}
              animate={{ scale: 2.1, opacity: 0 }}
              transition={{
                duration: 0.5,
                delay: 0.06,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="absolute top-1/2 left-1/2 h-[min(74vw,74vh)] w-[min(74vw,74vh)] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#CAD2C5]/60 will-change-[transform,opacity]"
            />
          </div>
        )}

        {resumeKey !== null && (
          <div key={`resume-${resumeKey}`} className="absolute inset-0">
            <motion.div
              initial={{ scale: 1.9, opacity: 0.4 }}
              animate={{ scale: 0.12, opacity: 0 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="absolute top-1/2 left-1/2 h-[min(72vw,72vh)] w-[min(72vw,72vh)] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#84A98C]/65 will-change-[transform,opacity]"
            />
          </div>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  );
}
