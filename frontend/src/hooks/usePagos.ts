import { useMutation, useQueryClient } from '@tanstack/react-query';

import { type PagoCrear, pagosApi } from '@/api';

export function useProcesarPago() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: PagoCrear) => pagosApi.procesar(body),
    onSuccess: (pago) => {
      void queryClient.invalidateQueries({
        queryKey: ['ventas', 'compra', pago.idCompra],
      });
      if (pago.estado === 'APROBADO') {
        void queryClient.invalidateQueries({
          queryKey: ['ventas', 'compras', 'mias'],
        });
      }
    },
  });
}
