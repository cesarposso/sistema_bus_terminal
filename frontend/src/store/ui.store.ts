import { create } from 'zustand';

import { REVEAL_SCROLL_THRESHOLD } from '@/lib/frames';

export type ThemeMode = 'dark' | 'light';

const THEME_STORAGE_KEY = 'transp-theme';
const PRELOADER_SESSION_KEY = 'transp-preloader-seen';

function readInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') {
    return 'dark';
  }
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
  return stored === 'light' || stored === 'dark' ? stored : 'dark';
}

function readInitialPreloaderDone(): boolean {
  if (typeof window === 'undefined') {
    return true;
  }
  const prefersReducedMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  ).matches;
  if (prefersReducedMotion) {
    return true;
  }
  try {
    return window.sessionStorage.getItem(PRELOADER_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function applyThemeClass(theme: ThemeMode): void {
  if (typeof document === 'undefined') {
    return;
  }
  document.documentElement.classList.toggle('dark', theme === 'dark');
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignora errores de almacenamiento en contextos restringidos.
  }
}

interface UiState {
  theme: ThemeMode;
  preloaderDone: boolean;
  heroProgress: number;
  introComplete: boolean;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  finishPreloader: () => void;
  setHeroProgress: (progress: number) => void;
  completeIntro: () => void;
  resetIntro: () => void;
}

export const useUiStore = create<UiState>((set, get) => ({
  theme: readInitialTheme(),
  preloaderDone: readInitialPreloaderDone(),
  heroProgress: 0,
  introComplete: false,

  setTheme: (theme) => {
    applyThemeClass(theme);
    set({ theme });
  },

  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark';
    applyThemeClass(next);
    set({ theme: next });
  },

  finishPreloader: () => {
    try {
      window.sessionStorage.setItem(PRELOADER_SESSION_KEY, '1');
    } catch {
      // Ignora errores de sessionStorage en contextos restringidos.
    }
    set({ preloaderDone: true });
  },

  setHeroProgress: (progress) => {
    const clamped = Math.min(1, Math.max(0, progress));
    set((state) => ({
      heroProgress: clamped,
      introComplete:
        state.introComplete || clamped >= REVEAL_SCROLL_THRESHOLD,
    }));
  },

  completeIntro: () => set({ heroProgress: 1, introComplete: true }),

  resetIntro: () => set({ heroProgress: 0, introComplete: false }),
}));
