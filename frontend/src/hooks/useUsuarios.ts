import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { authApi, type EstadoUsuario } from '@/api';

export function useUsuariosAdmin() {
  return useQuery({
    queryKey: ['usuarios', 'admin'],
    queryFn: () => authApi.listarUsuarios(100, 0),
  });
}

export function useCambiarEstadoUsuario() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      idUsuario,
      estado,
    }: {
      idUsuario: number;
      estado: EstadoUsuario;
    }) => authApi.cambiarEstadoUsuario(idUsuario, estado),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['usuarios', 'admin'] });
    },
  });
}
