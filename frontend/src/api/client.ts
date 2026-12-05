import createClient from 'openapi-fetch';

import type { paths } from './schema';

export const ACCESS_TOKEN_KEY = 'viajandoya-access-token';

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export const API_BASE_URL = (import.meta.env?.VITE_API_URL ?? '')
  .trim()
  .replace(/\/+$/, '')
  .replace(/\/api\/v1$/, '');

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(ACCESS_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAccessToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.localStorage.setItem(ACCESS_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(ACCESS_TOKEN_KEY);
    }
  } catch {
    // Ignora errores de almacenamiento en contextos restringidos.
  }
}

let unauthorizedHandler: (() => void) | null = null;
let forbiddenHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function setForbiddenHandler(handler: (() => void) | null): void {
  forbiddenHandler = handler;
}

export const apiClient = createClient<paths>({
  baseUrl: API_BASE_URL,
});

apiClient.use({
  onRequest({ request }) {
    const token = getAccessToken();
    if (token && !request.headers.has('Authorization')) {
      request.headers.set('Authorization', `Bearer ${token}`);
    }
    return request;
  },
  onResponse({ request, response }) {
    if (
      response.status === 401 &&
      !request.url.includes('/api/v1/auth/login') &&
      !request.url.includes('/api/v1/auth/logout') &&
      getAccessToken()
    ) {
      setAccessToken(null);
      unauthorizedHandler?.();
    } else if (response.status === 403) {
      forbiddenHandler?.();
    }
    return response;
  },
});

export function extractApiErrorDetail(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || !('detail' in error)) {
    return null;
  }
  const detail = (error as { detail?: unknown }).detail;
  if (typeof detail === 'string') {
    return detail;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0];
    if (
      typeof first === 'object' &&
      first !== null &&
      'msg' in first &&
      typeof (first as { msg?: unknown }).msg === 'string'
    ) {
      return (first as { msg: string }).msg.replace(/^Value error,\s*/i, '');
    }
  }
  return null;
}

export function unwrapApiResponse<T>(
  result: { data?: T; error?: unknown; response: Response },
  context: string,
): T {
  if (result.error !== undefined || result.data === undefined) {
    const detail = extractApiErrorDetail(result.error);
    throw new ApiError(
      detail ?? `${context} (${result.response.status})`,
      result.response.status,
    );
  }
  return result.data;
}
