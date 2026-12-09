import type { ReactNode } from 'react';
import { ShieldAlert } from 'lucide-react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';

import type { RolUsuario } from '@/api';
import { EmptyState } from '@/components/shared/EmptyState';
import { BentoCard } from '@/components/ui/bento-card';
import { useAuthStore } from '@/store/auth.store';

interface ProtectedRouteProps {
  allowedRoles?: readonly RolUsuario[];
  children?: ReactNode;
}

export function ProtectedRoute({
  allowedRoles,
  children,
}: ProtectedRouteProps) {
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  const sessionNotice = useAuthStore((s) => s.sessionNotice);

  if (status === 'idle' || status === 'loading') {
    return (
      <div className="mx-auto max-w-lg py-10">
        <BentoCard
          role="status"
          aria-live="polite"
          className="px-6 py-10 text-center text-sm text-muted-foreground"
        >
          Verificando sesión...
        </BentoCard>
      </div>
    );
  }

  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{
          from: `${location.pathname}${location.search}`,
          reason:
            sessionNotice === 'session-expired'
              ? 'session-expired'
              : 'auth-required',
        }}
      />
    );
  }

  if (allowedRoles && !allowedRoles.includes(user.rol)) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          icon={ShieldAlert}
          tone="warning"
          eyebrow="Acceso restringido · 403"
          title="No tienes permisos para esta vista"
          description="Esta sección es exclusiva para administradores autorizados de Viajando ya."
          action={{ label: 'Explorar horarios', to: '/buscar' }}
          secondaryAction={{ label: 'Ir a Mis tiquetes', to: '/confirmacion' }}
        />
      </div>
    );
  }

  return children ? <>{children}</> : <Outlet />;
}
