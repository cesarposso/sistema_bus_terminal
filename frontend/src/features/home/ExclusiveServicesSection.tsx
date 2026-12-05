import { useState } from 'react';
import {
  Armchair,
  ArrowRight,
  Crown,
  Package,
  Tv,
  type LucideIcon,
} from 'lucide-react';
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useReducedMotion,
} from 'motion/react';
import { Link } from 'react-router-dom';

import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

interface ServicioPilar {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  specs: readonly string[];
  href: string;
  cta: string;
  icon: LucideIcon;
}

const PILARES_SERVICIO: readonly ServicioPilar[] = [
  {
    id: 'cabinas',
    title: 'Cabinas Privadas',
    subtitle: 'Suites de descanso en primer piso',
    description:
      'Poltronas ergonómicas con reclinación de 160°, cortina divisoria de privacidad acústica, iluminación regulable de lectura y carga rápida USB-C de 65W.',
    specs: ['Reclinación 160°', 'USB-C 65W individual', 'Kit de descanso nocturno'],
    href: '/buscar?clase=VIP+Diamante',
    cta: 'Explorar salidas VIP',
    icon: Armchair,
  },
  {
    id: 'sala-vip',
    title: 'Sala VIP en Terminal',
    subtitle: 'Espera serena antes de abordar',
    description:
      'Acceso prioritario en terminales principales con barras de café de origen, zonas de trabajo silenciosas, custodia de equipaje y embarque directo sin filas.',
    specs: ['Check-in con QR', 'Café de especialidad', 'Embarque preferencial'],
    href: '/buscar',
    cta: 'Consultar terminales',
    icon: Crown,
  },
  {
    id: 'encomiendas',
    title: 'Encomiendas Express',
    subtitle: 'Logística segura entre ciudades',
    description:
      'Despacho puerta a puerta o terminal a terminal en bodega climatizada, con sellado inviolable, manifiesto digital y seguimiento por número de guía.',
    specs: ['Trazabilidad por lote', 'Bodega climatizada', 'Entrega en el mismo día'],
    href: '/buscar',
    cta: 'Ver rutas activas',
    icon: Package,
  },
  {
    id: 'entretenimiento',
    title: 'Entretenimiento a Bordo',
    subtitle: 'Conectividad continua en carretera',
    description:
      'Wi-Fi satelital Starlink de alta velocidad para videollamadas estables, pantallas táctiles individuales y catálogo curado de cine y audio sin conexión.',
    specs: ['Wi-Fi Starlink', 'Pantalla táctil 4K', 'Audio Bluetooth dual'],
    href: '/buscar?clase=Preferencial',
    cta: 'Ver flota equipada',
    icon: Tv,
  },
] as const;

export function ExclusiveServicesSection() {
  const shouldReduceMotion = useReducedMotion();
  const [activeId, setActiveId] = useState<string>(PILARES_SERVICIO[0].id);

  const activeService =
    PILARES_SERVICIO.find((item) => item.id === activeId) ?? PILARES_SERVICIO[0];
  const ActiveIcon = activeService.icon;

  return (
    <section
      id="servicios"
      aria-labelledby="heading-servicios"
      className="space-y-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2
          id="heading-servicios"
          className="font-display text-3xl font-semibold tracking-tight sm:text-4xl"
        >
          Servicios exclusivos
        </h2>
        <p className="max-w-md text-sm text-muted-foreground">
          Cuatro pilares pensados para transformar cada traslado intermunicipal
          en una estancia confortable.
        </p>
      </div>

      <LayoutGroup id="exclusive-services">
        <div
          role="tablist"
          aria-label="Pilares de servicio exclusivo"
          className="grid grid-cols-1 gap-1.5 rounded-[24px] border border-border bg-card/70 p-1.5 sm:grid-cols-2 lg:grid-cols-4"
        >
          {PILARES_SERVICIO.map((servicio) => {
            const Icon = servicio.icon;
            const isActive = servicio.id === activeService.id;

            return (
              <button
                key={servicio.id}
                type="button"
                role="tab"
                id={`tab-${servicio.id}`}
                aria-selected={isActive}
                aria-controls="service-detail-panel"
                onClick={() => setActiveId(servicio.id)}
                onPointerEnter={(event) => {
                  if (event.pointerType === 'mouse') {
                    setActiveId(servicio.id);
                  }
                }}
                className={cn(
                  'relative flex cursor-pointer items-center gap-3 rounded-[18px] px-4 py-3 text-left transition-[color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isActive
                    ? 'text-primary-foreground'
                    : 'text-foreground/80 hover:text-foreground',
                )}
              >
                {isActive && (
                  <motion.span
                    layoutId="exclusive-service-pill"
                    aria-hidden="true"
                    transition={
                      shouldReduceMotion
                        ? { duration: 0.01 }
                        : { type: 'spring', duration: 0.28, bounce: 0.1 }
                    }
                    className="absolute inset-0 rounded-[18px] bg-primary shadow-sm"
                  />
                )}

                <span
                  className={cn(
                    'relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-[background-color,color] duration-150 ease-[var(--ease-out)]',
                    isActive
                      ? 'bg-primary-foreground/15 text-primary-foreground'
                      : 'bg-muted text-primary dark:text-secondary',
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>

                <span className="relative z-10 font-display text-sm font-semibold">
                  {servicio.title}
                </span>
              </button>
            );
          })}
        </div>
      </LayoutGroup>

      <BentoCard
        id="service-detail-panel"
        role="tabpanel"
        aria-labelledby={`tab-${activeService.id}`}
        className="min-h-[224px] p-6 sm:min-h-[176px] sm:p-8"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeService.id}
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{
              opacity: 1,
              y: 0,
              transition: { duration: 0.18, ease: EASE_OUT },
            }}
            exit={
              shouldReduceMotion
                ? { opacity: 0, transition: { duration: 0.12 } }
                : { opacity: 0, y: -4, transition: { duration: 0.13, ease: EASE_OUT } }
            }
            className="grid items-center gap-6 lg:grid-cols-[1.4fr_auto]"
          >
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary dark:text-secondary">
                  <ActiveIcon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="font-display text-xl font-semibold">
                    {activeService.title}
                  </h3>
                  <p className="text-xs font-medium text-muted-foreground">
                    {activeService.subtitle}
                  </p>
                </div>
              </div>

              <p className="max-w-[65ch] text-sm leading-relaxed text-muted-foreground">
                {activeService.description}
              </p>

              <ul className="flex flex-wrap gap-2 pt-1">
                {activeService.specs.map((spec) => (
                  <li
                    key={spec}
                    className="tabular-nums rounded-full border border-border bg-muted/60 px-3 py-1 text-xs font-medium text-foreground"
                  >
                    {spec}
                  </li>
                ))}
              </ul>
            </div>

            <Link to={activeService.href} className="justify-self-start lg:justify-self-end">
              <Button variant="outline" className="rounded-full px-5">
                <span>{activeService.cta}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </Link>
          </motion.div>
        </AnimatePresence>
      </BentoCard>
    </section>
  );
}
