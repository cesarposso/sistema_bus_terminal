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
          : { duration: 0.36, ease: [0.22, 1, 0.36, 1] }
      }
      className="fixed top-3 left-4 z-50 mix-blend-difference text-white lg:top-5 lg:left-6"
    >
      <Link
        to="/"
        aria-label="Viajando ya Inicio"
        className="flex items-center gap-2 rounded-sm transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 lg:gap-3"
      >
        <img
          src="/logo-viajando-ya.png"
          alt=""
          aria-hidden="true"
          className="h-7 w-7 object-contain brightness-0 invert lg:h-9 lg:w-9"
        />
        <span className="font-display text-base leading-none font-semibold whitespace-nowrap lg:text-lg">
          Viajando ya
        </span>
      </Link>
    </motion.div>
  );
}
