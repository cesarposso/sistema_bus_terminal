import { lazy, type ComponentType } from 'react';
import { createBrowserRouter } from 'react-router-dom';

import { Layout } from '@/components/shared/Layout';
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
const AsientosPage = lazyNamed(() => import('@/pages/Asientos'), 'Asientos');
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
const ThemeTesterPage = lazyNamed(
  () => import('@/pages/ThemeTester'),
  'ThemeTester',
);

export const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <Home /> },
      { path: 'buscar', element: <BuscarPage /> },
      { path: 'asientos', element: <AsientosPage /> },
      { path: 'compra', element: <CompraPage /> },
      { path: 'pago', element: <PagoPage /> },
      { path: 'confirmacion', element: <ConfirmacionPage /> },
      { path: 'login', element: <LoginPage /> },
      { path: 'restablecer', element: <RestablecerPage /> },
      { path: 'panel', element: <PanelPage /> },
      { path: 'theme-test', element: <ThemeTesterPage /> },
    ],
  },
]);
