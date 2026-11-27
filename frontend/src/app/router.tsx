import { createBrowserRouter } from 'react-router-dom';

import { Layout } from '@/components/shared/Layout';
import { Asientos } from '@/pages/Asientos';
import { Buscar } from '@/pages/Buscar';
import { Compra } from '@/pages/Compra';
import { Confirmacion } from '@/pages/Confirmacion';
import { Home } from '@/pages/Home';
import { Login } from '@/pages/Login';
import { Pago } from '@/pages/Pago';
import { Panel } from '@/pages/Panel';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <Home /> },
      { path: 'buscar', element: <Buscar /> },
      { path: 'asientos', element: <Asientos /> },
      { path: 'compra', element: <Compra /> },
      { path: 'pago', element: <Pago /> },
      { path: 'confirmacion', element: <Confirmacion /> },
      { path: 'login', element: <Login /> },
      { path: 'panel', element: <Panel /> },
    ],
  },
]);
