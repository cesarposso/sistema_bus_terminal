export type TourRouteId =
  | '/'
  | '/buscar'
  | '/asientos'
  | '/compra'
  | '/pago'
  | '/confirmacion'
  | '/panel';

export type TourPlacement = 'auto' | 'top' | 'bottom';

export interface TourStep {
  id: string;
  selector: string;
  title: string;
  description: string;
  placement?: TourPlacement;
  /** Si el elemento no existe en pantalla (p. ej. panel aún cerrado), se omite del conteo activo. */
  skipIfHidden?: boolean;
}

export interface RouteTourConfig {
  route: TourRouteId;
  routeTitle: string;
  steps: readonly TourStep[];
}
