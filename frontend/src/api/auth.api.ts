import { apiClient, unwrapApiResponse } from './client';
import type { components } from './schema';

export type Usuario = components['schemas']['UsuarioRespuesta'];
export type EstadoUsuario = components['schemas']['EstadoUsuario'];
export type RolUsuario = components['schemas']['Rol'];
export type TipoDocumento = components['schemas']['TipoDocumento'];
export type LoginPayload = components['schemas']['UsuarioIniciarSesion'];
export type RegisterPayload = components['schemas']['UsuarioRegistrar'];
export type TokenAcceso = components['schemas']['TokenAcceso'];
export type MensajeRespuesta = components['schemas']['Mensaje'];
export type SolicitarRecuperacionPayload =
  components['schemas']['SolicitarRecuperacion'];
export type RestablecerContrasenaPayload =
  components['schemas']['RestablecerContrasena'];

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

  async recuperar(correo: string): Promise<MensajeRespuesta> {
    const res = await apiClient.POST('/api/v1/auth/recuperar', {
      body: { correo },
    });
    return unwrapApiResponse(
      res,
      'No pudimos procesar la solicitud de recuperación',
    );
  },

  async restablecer(
    token: string,
    nuevaContrasena: string,
  ): Promise<MensajeRespuesta> {
    const res = await apiClient.POST('/api/v1/auth/restablecer', {
      body: { token, nuevaContrasena },
    });
    return unwrapApiResponse(res, 'No pudimos actualizar tu contraseña');
  },

  async listarUsuarios(limite = 100, desde = 0): Promise<Usuario[]> {
    const res = await apiClient.GET('/api/v1/usuarios', {
      params: { query: { limite, desde } },
    });
    return unwrapApiResponse(res, 'Error al consultar los usuarios');
  },

  async cambiarEstadoUsuario(
    idUsuario: number,
    estado: EstadoUsuario,
  ): Promise<Usuario> {
    const res = await apiClient.PATCH('/api/v1/usuarios/{id_usuario}/estado', {
      params: { path: { id_usuario: idUsuario } },
      body: { estado },
    });
    return unwrapApiResponse(res, 'Error al cambiar el estado del usuario');
  },
};
