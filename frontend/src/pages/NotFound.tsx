import { Compass } from 'lucide-react';

import { EmptyState } from '@/components/shared/EmptyState';

export function NotFound() {
  return (
    <div className="mx-auto max-w-xl py-8 sm:py-12">
      <EmptyState
        icon={Compass}
        eyebrow="Error 404"
        title="Página no encontrada"
        description="La ruta que intentas abrir no existe o fue trasladada."
        action={{ label: 'Volver al inicio', to: '/' }}
        secondaryAction={{ label: 'Ver horarios disponibles', to: '/buscar' }}
      />
    </div>
  );
}
