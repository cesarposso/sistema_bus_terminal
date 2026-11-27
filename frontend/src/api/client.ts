import createClient from 'openapi-fetch';

import type { paths } from './schema';

export const API_BASE_URL = import.meta.env.VITE_API_URL || '/api/v1';

export const apiClient = createClient<paths>({
  baseUrl: API_BASE_URL,
});
