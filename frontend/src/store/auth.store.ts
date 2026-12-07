import { create } from 'zustand';

import {
  ACCESS_TOKEN_KEY,
  authApi,
  getAccessToken,
  type LoginPayload,
  type RegisterPayload,
  setAccessToken,
  setUnauthorizedHandler,
  type Usuario,
} from '@/api';
import { queryClient } from '@/lib/queryClient';

export type AuthStatus = 'idle' | 'loading' | 'authenticated' | 'unauthenticated';
export type SessionNotice = 'session-expired' | null;

interface AuthState {
  token: string | null;
  user: Usuario | null;
  status: AuthStatus;
  sessionNotice: SessionNotice;
  setSessionNotice: (notice: SessionNotice) => void;
  clearSessionNotice: () => void;
  clearSession: (notice?: SessionNotice) => void;
  hydrate: () => Promise<void>;
  login: (payload: LoginPayload) => Promise<Usuario>;
  register: (payload: RegisterPayload) => Promise<Usuario>;
  logout: () => Promise<void>;
}

const initialToken = getAccessToken();

export const useAuthStore = create<AuthState>((set, get) => ({
  token: initialToken,
  user: null,
  status: initialToken ? 'idle' : 'unauthenticated',
  sessionNotice: null,

  setSessionNotice: (notice) => set({ sessionNotice: notice }),

  clearSessionNotice: () => set({ sessionNotice: null }),

  clearSession: (notice = null) => {
    setAccessToken(null);
    queryClient.clear();
    set({
      token: null,
      user: null,
      status: 'unauthenticated',
      sessionNotice: notice,
    });
  },

  hydrate: async () => {
    const token = getAccessToken();
    if (!token) {
      set({
        token: null,
        user: null,
        status: 'unauthenticated',
        sessionNotice: null,
      });
      return;
    }
    if (get().status === 'loading') {
      return;
    }
    set({ token, status: 'loading' });
    try {
      const user = await authApi.me();
      set({ token, user, status: 'authenticated', sessionNotice: null });
    } catch {
      get().clearSession(null);
    }
  },

  login: async (payload) => {
    const { accessToken } = await authApi.login(payload);
    setAccessToken(accessToken);
    try {
      const user = await authApi.me();
      set({
        token: accessToken,
        user,
        status: 'authenticated',
        sessionNotice: null,
      });
      return user;
    } catch (error) {
      get().clearSession(null);
      throw error;
    }
  },

  register: async (payload) => {
    await authApi.register(payload);
    return get().login({
      correo: payload.correo,
      contrasena: payload.contrasena,
    });
  },

  logout: async () => {
    const activeToken = get().token;
    try {
      if (activeToken) {
        await authApi.logout();
      }
    } catch {
      // Si el token ya expiró o falló la red, igual se limpia la sesión local.
    } finally {
      get().clearSession(null);
    }
  },
}));

setUnauthorizedHandler(() => {
  const { status } = useAuthStore.getState();
  // Durante hydrate inicial con token vencido no mostramos aviso en rutas publicas.
  useAuthStore
    .getState()
    .clearSession(status === 'loading' ? null : 'session-expired');
});

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== ACCESS_TOKEN_KEY) return;
    if (!event.newValue) {
      useAuthStore.getState().clearSession(null);
      return;
    }
    if (event.newValue !== useAuthStore.getState().token) {
      queryClient.clear();
      void useAuthStore.getState().hydrate();
    }
  });
}
