import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';

import { cn } from '@/lib/utils';

const SCRAMBLE_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%-';

interface ScrambleTextProps {
  text: string;
  as?: 'h1' | 'h2' | 'h3' | 'span';
  trigger?: boolean;
  className?: string;
}

export function ScrambleText({
  text,
  as: Tag = 'span',
  trigger = true,
  className,
}: ScrambleTextProps) {
  const shouldReduceMotion = useReducedMotion();
  const displayRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const el = displayRef.current;
    if (!el) return;

    if (!trigger || shouldReduceMotion) {
      el.textContent = text;
      return;
    }

    const duration = 560;
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const revealedCount = Math.floor(progress * text.length);

      let output = '';
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === ' ') {
          output += ' ';
        } else if (i < revealedCount) {
          output += ch;
        } else {
          output +=
            SCRAMBLE_GLYPHS[Math.floor(Math.random() * SCRAMBLE_GLYPHS.length)];
        }
      }

      el.textContent = output;

      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        el.textContent = text;
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [shouldReduceMotion, text, trigger]);

  return (
    <Tag className={cn('inline-grid', className)}>
      {/* Reserva dimensiones exactas sin saltos de layout durante el cifrado */}
      <span aria-hidden="true" className="invisible col-start-1 row-start-1">
        {text}
      </span>
      <span
        ref={displayRef}
        aria-hidden="true"
        className="col-start-1 row-start-1"
      >
        {text}
      </span>
      <span className="sr-only">{text}</span>
    </Tag>
  );
}
