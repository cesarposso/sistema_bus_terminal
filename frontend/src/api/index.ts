import { apiClient } from './client';
import { httpViajesApi, mockViajesApi, type ViajesApi } from './viajes.api';

const useMock = import.meta.env.VITE_USE_MOCK === 'true';

export const viajesApi: ViajesApi = useMock ? mockViajesApi : httpViajesApi;
export { apiClient };
