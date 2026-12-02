import type { RouteTourConfig, TourRouteId } from './tour.types';

export const TOUR_CONFIGS: Record<TourRouteId, RouteTourConfig> = {
  '/': {
    route: '/',
    routeTitle: 'Inicio',
    steps: [
      {
        id: 'home-search',
        selector: '[data-tour="home-search"]',
        title: 'Busca tu viaje aquí',
        description:
          'Escribe de qué ciudad sales, a dónde vas, el día y cuántas personas viajan. Luego toca el botón Buscar horarios.',
        placement: 'top',
      },
      {
        id: 'nav-top',
        selector: '[data-tour="nav-top"]',
        title: 'Menú principal',
        description:
          'En esta barra de arriba puedes volver al inicio, ver los servicios disponibles o acceder a tu cuenta y al panel.',
        placement: 'bottom',
      },
      {
        id: 'nav-dock',
        selector: '[data-tour="nav-dock"]',
        title: 'Accesos rápidos y tema',
        description:
          'Desde estos botones llegas rápido a buscar rutas, ver tus tiquetes o cambiar la pantalla entre modo claro y oscuro.',
        placement: 'auto',
      },
    ],
  },
  '/buscar': {
    route: '/buscar',
    routeTitle: 'Horarios y rutas',
    steps: [
      {
        id: 'buscar-form',
        selector: '[data-tour="buscar-form"]',
        title: 'Cambia tu búsqueda cuando quieras',
        description:
          'Aquí puedes elegir otra ciudad, tocar Hoy o Mañana para cambiar el día y sumar o quitar pasajeros sin volver atrás.',
        placement: 'bottom',
      },
      {
        id: 'buscar-filtros',
        selector: '[data-tour="buscar-filtros"]',
        title: 'Filtra por horario o comodidad',
        description:
          'Si aparecen muchos viajes, escoge si prefieres salir en la mañana, tarde o noche, o elige el tipo de bus que buscas.',
        placement: 'bottom',
      },
      {
        id: 'buscar-resultados',
        selector: '[data-tour="buscar-resultados"]',
        title: 'Elige el bus que más te sirva',
        description:
          'Cada tarjeta muestra la hora de salida, cuántas sillas quedan y el precio. Toca el botón para pasar a elegir tu asiento.',
        placement: 'top',
      },
    ],
  },
  '/asientos': {
    route: '/asientos',
    routeTitle: 'Selección de asientos',
    steps: [
      {
        id: 'asientos-mapa',
        selector: '[data-tour="asientos-mapa"]',
        title: 'Escoge tu silla en el bus',
        description:
          'Toca una silla libre para apartarla. Si cambias de idea, vuelve a tocarla para soltarla. Puedes elegir hasta 5 sillas.',
        placement: 'auto',
      },
      {
        id: 'asientos-resumen',
        selector: '[data-tour="asientos-resumen"]',
        title: 'Revisa tus sillas y el valor total',
        description:
          'Aquí ves los números de silla que elegiste y cuánto cuesta el viaje en total antes de continuar.',
        placement: 'auto',
      },
      {
        id: 'asientos-continuar',
        selector: '[data-tour="asientos-continuar"]',
        title: 'Avanza al siguiente paso',
        description:
          'Cuando ya tengas tus sillas listas, toca este botón para escribir los datos de las personas que viajan.',
        placement: 'top',
      },
    ],
  },
  '/compra': {
    route: '/compra',
    routeTitle: 'Datos de compra',
    steps: [
      {
        id: 'compra-pasajeros',
        selector: '[data-tour="compra-pasajeros"]',
        title: 'Escribe los datos de quien viaja',
        description:
          'Completa el nombre y el número de documento de cada pasajero tal como aparece en su cédula o pasaporte.',
        placement: 'bottom',
      },
      {
        id: 'compra-contacto',
        selector: '[data-tour="compra-contacto"]',
        title: 'Dónde te enviamos los tiquetes',
        description:
          'Ingresa tu correo y tu número de teléfono. Ahí te llegará el comprobante y el código QR para subir al bus.',
        placement: 'top',
      },
      {
        id: 'compra-resumen',
        selector: '[data-tour="compra-resumen"]',
        title: 'Verifica y pasa a pagar',
        description:
          'Comprueba la ruta, las sillas y el valor total. Cuando todo esté lleno, toca Continuar al pago.',
        placement: 'auto',
      },
    ],
  },
  '/pago': {
    route: '/pago',
    routeTitle: 'Pasarela de pago',
    steps: [
      {
        id: 'pago-temporizador',
        selector: '[data-tour="pago-temporizador"]',
        title: 'Tus sillas están apartadas',
        description:
          'Este reloj indica cuántos minutos quedan con tus sillas reservadas para que pagues con calma sin perderlas.',
        placement: 'bottom',
      },
      {
        id: 'pago-metodos',
        selector: '[data-tour="pago-metodos"], [data-tour="pago-pasos-movil"]',
        title: 'Escoge cómo quieres pagar',
        description:
          'Puedes pagar con tarjeta, transferencia bancaria por PSE o billetera digital como Nequi o Daviplata.',
        placement: 'bottom',
      },
      {
        id: 'pago-detalles',
        selector: '[data-tour="pago-detalles"], [data-tour="pago-pasos-movil"]',
        title: 'Llena los datos y confirma',
        description:
          'Completa los datos del medio elegido y toca confirmar pago para emitir tus tiquetes al instante.',
        placement: 'top',
      },
    ],
  },
  '/confirmacion': {
    route: '/confirmacion',
    routeTitle: 'Mis tiquetes',
    steps: [
      {
        id: 'tiquetes-filtros',
        selector: '[data-tour="tiquetes-filtros"]',
        title: 'Encuentra rápido tu pasaje',
        description:
          'Escribe una ciudad, nombre o código para buscar, o toca los botones para ver solo los tiquetes activos, abordados o cancelados.',
        placement: 'bottom',
      },
      {
        id: 'tiquetes-lista',
        selector: '[data-tour="tiquetes-lista"]',
        title: 'Toca un tiquete para abrir tu pase',
        description:
          'Al tocar cualquiera de estas tarjetas verás el código QR de abordaje, el andén y la opción para descargarlo o imprimirlo en PDF.',
        placement: 'top',
      },
      {
        id: 'tiquetes-detalle',
        selector: '[data-tour="tiquetes-detalle"]',
        title: 'Descarga o imprime tu pase',
        description:
          'Desde aquí puedes guardar o imprimir el tiquete en PDF, revisar tu andén o empezar a comprar otro viaje.',
        placement: 'auto',
        skipIfHidden: true,
      },
    ],
  },
  '/panel': {
    route: '/panel',
    routeTitle: 'Panel operativo',
    steps: [
      {
        id: 'panel-metricas',
        selector: '[data-tour="panel-metricas"]',
        title: 'Resumen general de la terminal',
        description:
          'Estos tres medidores muestran qué tan llenos van los buses, cuántas reservas están en curso y qué salidas tienen pocos cupos.',
        placement: 'bottom',
      },
      {
        id: 'panel-salidas',
        selector: '[data-tour="panel-salidas"]',
        title: 'Gestiona tus viajes',
        description:
          'Aquí ves cada salida con sus sillas libres. Puedes filtrar por cupo crítico, crear un nuevo viaje o editar y borrar los existentes.',
        placement: 'top',
      },
      {
        id: 'panel-alertas',
        selector: '[data-tour="panel-alertas"]',
        title: 'Avisos en tiempo real',
        description:
          'En esta sección aparecen las alertas recientes de cupos bajos, bloqueos temporales de sillas y andenes habilitados.',
        placement: 'top',
      },
      {
        id: 'panel-mapa',
        selector: '[data-tour="panel-mapa"]',
        title: 'Mapa de flota en vivo',
        description:
          'Aquí puedes seguir el recorrido de los buses activos y ver el estado general de la operación en ruta.',
        placement: 'top',
      },
    ],
  },
};

export function isTourRoute(pathname: string): pathname is TourRouteId {
  return Object.prototype.hasOwnProperty.call(TOUR_CONFIGS, pathname);
}
