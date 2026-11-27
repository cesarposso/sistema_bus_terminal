import {
  ArrowRight,
  Bus,
  Crown,
  Package,
  ShieldCheck,
  Tv,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import { MagneticSurface } from '@/components/ui/magnetic-surface';
import { ScrambleText } from '@/components/ui/scramble-text';
import { ScrollFrames } from '@/features/hero-scroll/ScrollFrames';
import { getLocalDateIso } from '@/lib/date';
import { cn } from '@/lib/utils';

const DESTINOS_POPULARES = [
  {
    origen: 'Barranquilla',
    destino: 'Cartagena',
    tarifaBase: 38000,
    duracion: '2h 15m',
    disponibilidad: '17 sillas hoy',
    critico: false,
  },
  {
    origen: 'Bucaramanga',
    destino: 'Bogotá',
    tarifaBase: 92000,
    duracion: '8h 00m',
    disponibilidad: 'Últimas 2 VIP',
    critico: true,
  },
  {
    origen: 'Montería',
    destino: 'Medellín',
    tarifaBase: 108000,
    duracion: '8h 30m',
    disponibilidad: '15 cupos',
    critico: false,
  },
  {
    origen: 'Valledupar',
    destino: 'Barranquilla',
    tarifaBase: 68000,
    duracion: '4h 30m',
    disponibilidad: '23 cupos',
    critico: false,
  },
] as const;

const SERVICIOS = [
  {
    title: 'Pasajes Intermunicipales',
    description:
      'Salidas frecuentes desde terminales conectadas con confirmación inmediata y QR digital.',
    icon: Bus,
  },
  {
    title: 'Servicio Ejecutivo VIP',
    description:
      'Sillas reclinables hasta 160°, doble piso y reserva anticipada de ubicación preferencial.',
    icon: Crown,
  },
  {
    title: 'Envíos y Carga',
    description:
      'Transporte de paquetes y encomiendas intermunicipales con trazabilidad por manifiesto.',
    icon: Package,
  },
  {
    title: 'Entretenimiento a bordo',
    description:
      'Conectividad Wi-Fi, puertos USB individuales y pantallas de contenido en flota seleccionada.',
    icon: Tv,
  },
] as const;

const NOVEDADES = [
  {
    title: 'Bloqueo temporal sincronizado',
    detail:
      'Mientras eliges tus sillas en el mapa, el sistema reserva tu selección en tiempo real para evitar duplicados.',
    tag: 'Tiempo real',
  },
  {
    title: 'Tarifas nocturnas en corredor Caribe',
    detail:
      'Nuevas frecuencias nocturnas en las rutas Barranquilla, Cartagena y Valledupar con tarifa fija.',
    tag: 'Operación',
  },
  {
    title: 'Embarque ágil con tiquete digital',
    detail:
      'Presenta el código QR de tu tiquete directamente en plataforma sin impresión física.',
    tag: 'Terminal',
  },
] as const;

export function Home() {
  const hoy = getLocalDateIso(0);

  return (
    <div>
      <ScrollFrames />

      <div className="mx-auto max-w-6xl space-y-20 px-4 py-16 sm:px-6 md:pl-24">
        {/* a) Destinos más populares */}
        <section aria-labelledby="heading-destinos" className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1">
              <ScrambleText
                as="h2"
                text="Destinos más populares"
                className="font-display text-2xl font-semibold tracking-tight sm:text-3xl"
              />
              <p id="heading-destinos" className="text-sm text-muted-foreground">
                Corredores principales con salidas diarias y reserva directa de
                asientos.
              </p>
            </div>
            <Link to="/buscar">
              <Button variant="outline">Ver todas las rutas</Button>
            </Link>
          </div>

          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {DESTINOS_POPULARES.map((ruta) => {
              const href = `/buscar?origen=${encodeURIComponent(ruta.origen)}&destino=${encodeURIComponent(ruta.destino)}&fecha=${hoy}`;
              return (
                <li key={`${ruta.origen}-${ruta.destino}`}>
                  <MagneticSurface strength={4} className="h-full">
                    <BentoCard className="interactive-hover flex h-full flex-col justify-between p-6">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="tabular-nums text-xs font-medium text-muted-foreground">
                            {ruta.duracion}
                          </span>
                          <span
                            className={cn(
                              'tabular-nums rounded-full px-2.5 py-0.5 text-[11px] font-medium',
                              ruta.critico
                                ? 'bg-destructive/15 text-destructive'
                                : 'bg-secondary/25 text-foreground',
                            )}
                          >
                            {ruta.disponibilidad}
                          </span>
                        </div>

                        <h3 className="font-display text-lg font-semibold leading-snug">
                          {ruta.origen} → {ruta.destino}
                        </h3>
                      </div>

                      <div className="mt-6 space-y-4 border-t border-border pt-4">
                        <div className="flex items-baseline justify-between">
                          <span className="text-xs text-muted-foreground">
                            Desde
                          </span>
                          <span className="tabular-nums text-lg font-semibold">
                            ${ruta.tarifaBase.toLocaleString('es-CO')}
                          </span>
                        </div>

                        <Link to={href} className="block">
                          <Button size="sm" className="w-full">
                            <span>Ver horarios</span>
                            <ArrowRight
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </Button>
                        </Link>
                      </div>
                    </BentoCard>
                  </MagneticSurface>
                </li>
              );
            })}
          </ul>
        </section>

        {/* b) Nuestros Servicios */}
        <section
          id="servicios"
          aria-labelledby="heading-servicios"
          className="space-y-6"
        >
          <div className="space-y-1">
            <h2
              id="heading-servicios"
              className="font-display text-2xl font-semibold tracking-tight sm:text-3xl"
            >
              Nuestros servicios
            </h2>
            <p className="text-sm text-muted-foreground">
              Categorías diseñadas para viajes intermunicipales cómodos y
              operación confiable.
            </p>
          </div>

          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {SERVICIOS.map((servicio) => {
              const Icon = servicio.icon;
              return (
                <li key={servicio.title}>
                  <BentoCard className="interactive-hover flex h-full flex-col justify-between p-6">
                    <div className="space-y-4">
                      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/15 text-primary dark:text-secondary">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="space-y-1.5">
                        <h3 className="font-display text-base font-semibold">
                          {servicio.title}
                        </h3>
                        <p className="text-sm leading-relaxed text-muted-foreground">
                          {servicio.description}
                        </p>
                      </div>
                    </div>
                  </BentoCard>
                </li>
              );
            })}
          </ul>
        </section>

        {/* c) Novedades y Compromiso de Viaje Seguro */}
        <section aria-labelledby="heading-novedades" className="space-y-6">
          <div className="space-y-1">
            <h2
              id="heading-novedades"
              className="font-display text-2xl font-semibold tracking-tight sm:text-3xl"
            >
              Novedades y viaje seguro
            </h2>
            <p className="text-sm text-muted-foreground">
              Avisos operativos vigentes y estándares de respaldo en carretera.
            </p>
          </div>

          <ul className="grid gap-4 md:grid-cols-3">
            {NOVEDADES.map((item) => (
              <li key={item.title}>
                <BentoCard className="flex h-full flex-col justify-between p-6">
                  <div className="space-y-3">
                    <span className="inline-flex rounded-full bg-secondary/25 px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                      {item.tag}
                    </span>
                    <h3 className="font-display text-base font-semibold">
                      {item.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {item.detail}
                    </p>
                  </div>
                </BentoCard>
              </li>
            ))}
          </ul>

          <BentoCard className="flex flex-col items-start justify-between gap-6 p-7 sm:flex-row sm:items-center">
            <div className="flex items-start gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
                <ShieldCheck className="h-6 w-6" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <h3 className="font-display text-lg font-semibold">
                  Compromiso de viaje seguro en toda la flota
                </h3>
                <p className="max-w-2xl text-sm text-muted-foreground">
                  Monitoreo GPS continuo, verificación previa de conductores en
                  terminal y respaldo de tiquetes con soporte offline en
                  taquilla.
                </p>
              </div>
            </div>

            <Link to="/buscar" className="shrink-0">
              <Button>Planear mi viaje</Button>
            </Link>
          </BentoCard>
        </section>
      </div>
    </div>
  );
}
