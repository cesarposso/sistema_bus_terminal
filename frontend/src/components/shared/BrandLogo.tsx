import { motion, useReducedMotion } from 'motion/react';
import { Link } from 'react-router-dom';

export function BrandLogo() {
  const shouldReduceMotion = useReducedMotion();

  return (
    <motion.div
      layoutId="brand-logo"
      transition={
        shouldReduceMotion
          ? { duration: 0 }
          : { type: 'spring', stiffness: 260, damping: 28, mass: 0.9 }
      }
      className="fixed top-6 left-6 z-50"
    >
      <Link
        to="/"
        aria-label="Viajando ya Inicio"
        className="glass-island flex items-center gap-2.5 rounded-full py-1.5 pr-3.5 pl-1.5 text-foreground transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97]"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary shadow-sm">
          <img
            src="/logo-viajando-ya.png"
            alt=""
            aria-hidden="true"
            className="h-5 w-5 object-contain brightness-0 invert"
          />
        </span>
        <span className="font-display text-sm font-bold tracking-tight">
          Viajando ya
        </span>
      </Link>
    </motion.div>
  );
}
