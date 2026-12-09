import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { isRouteErrorResponse, useRouteError } from 'react-router-dom';

import { EmptyState } from '@/components/shared/EmptyState';

interface ErrorViewProps {
  eyebrow?: string;
  description?: string;
}

function ErrorFallbackView({
  eyebrow = 'Error inesperado',
  description = 'No pudimos completar esta vista. Recarga la página o vuelve al inicio para continuar.',
}: ErrorViewProps) {
  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <EmptyState
        icon={AlertTriangle}
        tone="danger"
        eyebrow={eyebrow}
        title="Ocurrió un error inesperado"
        description={description}
        action={{
          label: 'Recargar página',
          onClick: () => window.location.reload(),
        }}
        secondaryAction={{
          label: 'Volver al inicio',
          onClick: () => window.location.assign('/'),
        }}
      />
    </div>
  );
}

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
}

export class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Error no controlado en la interfaz:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return <ErrorFallbackView />;
    }
    return this.props.children;
  }
}

export function RouteErrorBoundary() {
  const error = useRouteError();
  const eyebrow = isRouteErrorResponse(error)
    ? `Error ${error.status}`
    : 'Error inesperado';
  const description =
    isRouteErrorResponse(error) && error.statusText
      ? `${error.statusText}. Intenta recargar o regresa al inicio.`
      : undefined;

  return <ErrorFallbackView eyebrow={eyebrow} description={description} />;
}
