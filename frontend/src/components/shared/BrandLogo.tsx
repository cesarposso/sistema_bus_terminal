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
      className="fixed top-5 left-6 z-50 mix-blend-difference text-white"
    >
      <Link
        to="/"
        aria-label="Viajando ya Inicio"
        className="flex items-center gap-3 rounded-sm transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
      >
        <img
          src="/logo-viajando-ya.png"
          alt=""
          aria-hidden="true"
          className="h-9 w-9 object-contain brightness-0 invert sm:h-10 sm:w-10"
        />
        <span className="font-display text-lg leading-none font-bold tracking-tight uppercase sm:text-xl">
          VIAJANDO YA
        </span>
      </Link>
    </motion.div>
  );
}
