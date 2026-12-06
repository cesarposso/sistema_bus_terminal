import { create } from 'zustand';

import { TOUR_CONFIGS } from './tour.steps';
import type { TourRouteId } from './tour.types';

const SESSION_STORAGE_KEY = 'transp-onboarding-session-v1';

interface PersistedOnboarding {
  completedRoutes: Partial<Record<TourRouteId, boolean>>;
  skippedAll: boolean;
}

function readSessionState(): PersistedOnboarding {
  if (typeof window === 'undefined') {
    return { completedRoutes: {}, skippedAll: false };
  }

  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) {
      return { completedRoutes: {}, skippedAll: false };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { completedRoutes: {}, skippedAll: false };
    }

    const record = parsed as Record<string, unknown>;
    const rawRoutes =
      record.completedRoutes && typeof record.completedRoutes === 'object'
        ? (record.completedRoutes as Record<string, unknown>)
        : {};

    const completedRoutes: Partial<Record<TourRouteId, boolean>> = {};
    for (const key of Object.keys(TOUR_CONFIGS) as TourRouteId[]) {
      if (rawRoutes[key] === true) {
        completedRoutes[key] = true;
      }
    }

    return {
      completedRoutes,
      skippedAll: record.skippedAll === true,
    };
  } catch {
    return { completedRoutes: {}, skippedAll: false };
  }
}

function writeSessionState(state: PersistedOnboarding): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignora errores de sessionStorage en contextos restringidos.
  }
}

interface OnboardingState {
  completedRoutes: Partial<Record<TourRouteId, boolean>>;
  skippedAll: boolean;
  activeRoute: TourRouteId | null;
  stepIndex: number;
  timeStopSeq: number;
  resumeSeq: number;
  cancelSeq: number;
  buscarIntroReady: boolean;
  startTour: (route: TourRouteId) => void;
  nextStep: (visibleStepCount?: number) => void;
  prevStep: () => void;
  finishTour: () => void;
  skipTour: () => void;
  closeWithoutSaving: () => void;
  setBuscarIntroReady: (ready: boolean) => void;
  resetTours: () => void;
}

const initial = readSessionState();

// Persiste en sessionStorage (igual que PreloaderIntro y la intro de /buscar):
// si el usuario salta o completa el tutorial y recarga la página (F5), no vuelve a salir;
// al abrir la página en una pestaña o sesión nueva sí se muestra una única vez al inicio.
export const useOnboardingStore = create<OnboardingState>((set, get) => ({
  completedRoutes: initial.completedRoutes,
  skippedAll: initial.skippedAll,
  activeRoute: null,
  stepIndex: 0,
  timeStopSeq: 0,
  resumeSeq: 0,
  cancelSeq: 0,
  buscarIntroReady: false,

  startTour: (route) => {
    set((state) => ({
      activeRoute: route,
      stepIndex: 0,
      timeStopSeq: state.timeStopSeq + 1,
    }));
  },

  nextStep: (visibleStepCount) => {
    const { activeRoute, stepIndex, finishTour } = get();
    if (!activeRoute) return;
    const total = visibleStepCount ?? TOUR_CONFIGS[activeRoute].steps.length;
    if (stepIndex + 1 >= total) {
      finishTour();
      return;
    }
    set({ stepIndex: stepIndex + 1 });
  },

  prevStep: () => {
    set((state) => ({
      stepIndex: Math.max(0, state.stepIndex - 1),
    }));
  },

  finishTour: () => {
    const { activeRoute, completedRoutes, skippedAll } = get();
    if (!activeRoute) return;

    const nextCompleted: Partial<Record<TourRouteId, boolean>> = {
      ...completedRoutes,
      [activeRoute]: true,
    };
    writeSessionState({ completedRoutes: nextCompleted, skippedAll });

    set((state) => ({
      completedRoutes: nextCompleted,
      activeRoute: null,
      stepIndex: 0,
      resumeSeq: state.resumeSeq + 1,
    }));
  },

  skipTour: () => {
    const { activeRoute, completedRoutes } = get();
    const nextCompleted: Partial<Record<TourRouteId, boolean>> = activeRoute
      ? { ...completedRoutes, [activeRoute]: true }
      : completedRoutes;

    writeSessionState({ completedRoutes: nextCompleted, skippedAll: true });

    set((state) => ({
      completedRoutes: nextCompleted,
      skippedAll: true,
      activeRoute: null,
      stepIndex: 0,
      resumeSeq: state.resumeSeq + 1,
    }));
  },

  closeWithoutSaving: () => {
    set((state) => ({
      activeRoute: null,
      stepIndex: 0,
      cancelSeq: state.cancelSeq + 1,
    }));
  },

  setBuscarIntroReady: (ready) => {
    set({ buscarIntroReady: ready });
  },

  resetTours: () => {
    writeSessionState({ completedRoutes: {}, skippedAll: false });
    set({
      completedRoutes: {},
      skippedAll: false,
      activeRoute: null,
      stepIndex: 0,
    });
  },
}));
