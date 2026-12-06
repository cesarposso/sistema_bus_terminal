import { lazy, type ComponentType } from 'react';
import { createBrowserRouter } from 'react-router-dom';

import { RouteErrorBoundary } from '@/components/shared/AppErrorBoundary';
import { Layout } from '@/components/shared/Layout';
import { ProtectedRoute } from '@/components/shared/ProtectedRoute';
import { Home } from '@/pages/Home';

function lazyNamed<T extends Record<string, ComponentType>>(
  loader: () => Promise<T>,
  exportName: keyof T,
) {
  return lazy(async () => {
    const mod = await loader();
    return { default: mod[exportName] as ComponentType };
  });
}

const BuscarPage = lazyNamed(() => import('@/pages/Buscar'), 'Buscar');
const AsientosPage = lazyNamed(
  () => import('@/features/booking/SeatSelectionPage'),
  'SeatSelectionPage',
);
const CompraPage = lazyNamed(() => import('@/pages/Compra'), 'Compra');
const PagoPage = lazyNamed(() => import('@/pages/Pago'), 'Pago');
const ConfirmacionPage = lazyNamed(
  () => import('@/pages/Confirmacion'),
  'Confirmacion',
);
const LoginPage = lazyNamed(() => import('@/pages/Login'), 'Login');
const RestablecerPage = lazyNamed(
  () => import('@/pages/Restablecer'),
  'Restablecer',
);
const PanelPage = lazyNamed(() => import('@/pages/Panel'), 'Panel');
const NotFoundPage = lazyNamed(() => import('@/pages/NotFound'), 'NotFound');
const ThemeTesterPage = lazyNamed(
  () => import('@/pages/ThemeTester'),
  'ThemeTester',
);

export const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    errorElement: <RouteErrorBoundary />,
    children: [
      { index: true, element: <Home /> },
      { path: 'buscar', element: <BuscarPage /> },
      { path: 'asientos', element: <AsientosPage /> },
      { path: 'login', element: <LoginPage /> },
      { path: 'restablecer', element: <RestablecerPage /> },
      {
        element: <ProtectedRoute allowedRoles={['CLIENTE', 'ADMINISTRADOR']} />,
        children: [
          { path: 'compra', element: <CompraPage /> },
          { path: 'pago', element: <PagoPage /> },
          { path: 'confirmacion', element: <ConfirmacionPage /> },
        ],
      },
      {
        element: <ProtectedRoute allowedRoles={['ADMINISTRADOR']} />,
        children: [{ path: 'panel', element: <PanelPage /> }],
      },
      ...(import.meta.env.DEV
        ? [{ path: 'theme-test', element: <ThemeTesterPage /> }]
        : []),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]);
