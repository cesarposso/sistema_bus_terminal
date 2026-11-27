import Lenis from 'lenis';

export function initLenis(): { lenis: Lenis | null; destroy: () => void } {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (prefersReducedMotion) {
    return {
      lenis: null,
      destroy: () => {},
    };
  }

  // TODO: sincronizar con GSAP ScrollTrigger cuando se implemente hero-scroll.
  const lenis = new Lenis({
    autoRaf: true,
  });

  return {
    lenis,
    destroy: () => {
      lenis.destroy();
    },
  };
}
