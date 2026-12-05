import Lenis from 'lenis';

let activeLenis: Lenis | null = null;

export function getLenis(): Lenis | null {
  return activeLenis;
}

export function initLenis(): { lenis: Lenis | null; destroy: () => void } {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (prefersReducedMotion) {
    activeLenis = null;
    return {
      lenis: null,
      destroy: () => {},
    };
  }

  const lenis = new Lenis({
    autoRaf: true,
  });
  activeLenis = lenis;

  return {
    lenis,
    destroy: () => {
      if (activeLenis === lenis) {
        activeLenis = null;
      }
      lenis.destroy();
    },
  };
}
