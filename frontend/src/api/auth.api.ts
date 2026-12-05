import { apiClient, unwrapApiResponse } from './client';
import type { components } from './schema';

export type Usuario = components['schemas']['UsuarioRespuesta'];
export type RolUsuario = components['schemas']['Rol'];
export type TipoDocumento = components['schemas']['TipoDocumento'];
export type LoginPayload = components['schemas']['UsuarioIniciarSesion'];
export type RegisterPayload = components['schemas']['UsuarioRegistrar'];
export type TokenAcceso = components['schemas']['TokenAcceso'];

export const authApi = {
  async login(body: LoginPayload): Promise<TokenAcceso> {
    const res = await apiClient.POST('/api/v1/auth/login', { body });
    return unwrapApiResponse(res, 'Error al iniciar sesión');
  },

  async register(body: RegisterPayload): Promise<Usuario> {
    const res = await apiClient.POST('/api/v1/usuarios', { body });
    return unwrapApiResponse(res, 'Error al crear la cuenta');
  },

  async me(): Promise<Usuario> {
    const res = await apiClient.GET('/api/v1/usuarios/me');
    return unwrapApiResponse(res, 'Error al consultar la sesión');
  },

  async logout(): Promise<void> {
    await apiClient.POST('/api/v1/auth/logout');
  },
};
