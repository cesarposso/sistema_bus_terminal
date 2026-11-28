import { type FormEvent, type ReactNode, useState } from 'react';
import { ArrowRight, ArrowUp } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { Link } from 'react-router-dom';

import { cn } from '@/lib/utils';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

interface MaskedLineProps {
  children: ReactNode;
  delay?: number;
  className?: string;
}

function MaskedLine({ children, delay = 0, className }: MaskedLineProps) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <span className={cn('block overflow-hidden', className)}>
      <motion.span
        className="block"
        initial={shouldReduceMotion ? { opacity: 0 } : { y: '100%' }}
        whileInView={shouldReduceMotion ? { opacity: 1 } : { y: '0%' }}
        viewport={{ once: true, amount: 0.35 }}
        transition={{
          duration: shouldReduceMotion ? 0.2 : 0.56,
          delay: shouldReduceMotion ? 0 : delay,
          ease: EASE_OUT,
        }}
      >
        {children}
      </motion.span>
    </span>
  );
}

export function EditorialFooter() {
  const shouldReduceMotion = useReducedMotion();
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const handleSubscribe = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!email.trim()) return;
    setSubscribed(true);
    setEmail('');
  };

  const handleBackToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: shouldReduceMotion ? 'auto' : 'smooth',
    });
  };

  return (
    <footer className="border-t border-border pt-16">
      <div className="grid gap-12 md:grid-cols-[1fr_1fr_1.45fr]">
        {/* Columna 1: Terminales VIP y Sedes */}
        <div className="space-y-4">
          <h2 className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">
            <MaskedLine delay={0}>Terminales VIP y Sedes</MaskedLine>
          </h2>
          <address className="space-y-1.5 text-sm leading-relaxed not-italic text-foreground/90">
            <MaskedLine delay={0.05}>Bogotá Salitre · Sala VIP Piso 2</MaskedLine>
            <MaskedLine delay={0.09}>Medellín Norte · Módulo Ejecutivo A</MaskedLine>
            <MaskedLine delay={0.13}>Barranquilla Metropolitana · Puerta 4</MaskedLine>
            <MaskedLine delay={0.16} className="text-muted-foreground">
              Operación continua 24/7
            </MaskedLine>
          </address>
        </div>

        {/* Columna 2: Canales de Atención y Línea Segura */}
        <div className="space-y-6">
          <div className="space-y-3">
            <h2 className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">
              <MaskedLine delay={0}>Canales de Atención</MaskedLine>
            </h2>
            <nav aria-label="Enlaces de servicio" className="space-y-1.5 text-sm">
              <MaskedLine delay={0.05}>
                <Link
                  to="/buscar"
                  className="inline-block underline-offset-4 transition-colors duration-150 hover:text-primary hover:underline dark:hover:text-secondary"
                >
                  Rutas y Horarios
                </Link>
              </MaskedLine>
              <MaskedLine delay={0.09}>
                <Link
                  to="/confirmacion"
                  className="inline-block underline-offset-4 transition-colors duration-150 hover:text-primary hover:underline dark:hover:text-secondary"
                >
                  Mis Tiquetes
                </Link>
              </MaskedLine>
              <MaskedLine delay={0.13}>
                <Link
                  to="/panel"
                  className="inline-block underline-offset-4 transition-colors duration-150 hover:text-primary hover:underline dark:hover:text-secondary"
                >
                  Panel Operativo
                </Link>
              </MaskedLine>
            </nav>
          </div>

          <div className="space-y-1.5 text-sm">
            <p className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">
              <MaskedLine delay={0.13}>Línea Segura 24/7</MaskedLine>
            </p>
            <MaskedLine delay={0.16} className="tabular-nums font-medium">
              01 8000 412 890
            </MaskedLine>
            <MaskedLine delay={0.18} className="text-muted-foreground">
              concierge@trans-p.co
            </MaskedLine>
          </div>
        </div>

        {/* Columna 3: Suscripción minimalista */}
        <div className="space-y-6">
          <h2 className="font-display text-3xl font-semibold leading-[1.08] tracking-tight sm:text-4xl">
            <MaskedLine delay={0}>Recibe rutas y</MaskedLine>
            <MaskedLine delay={0.07}>tarifas exclusivas</MaskedLine>
          </h2>

          <form
            onSubmit={handleSubscribe}
            className="flex items-center gap-2 rounded-2xl border border-border bg-card/85 p-1.5 shadow-[var(--shadow-bento)] focus-within:ring-2 focus-within:ring-ring"
          >
            <input
              type="email"
              required
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (subscribed) setSubscribed(false);
              }}
              aria-label="Correo electrónico para rutas y tarifas exclusivas"
              placeholder="Tu correo electrónico"
              className="h-10 min-w-0 flex-1 bg-transparent px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Suscribirse a rutas y tarifas exclusivas"
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-primary text-primary-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>

          <p aria-live="polite" className="min-h-[1.25rem] text-xs text-muted-foreground">
            {subscribed
              ? 'Registro confirmado. Recibirás nuestras aperturas de rutas VIP.'
              : 'Sin spam. Solo nuevas frecuencias nocturnas y beneficios en Sala VIP.'}
          </p>
        </div>
      </div>

      {/* Barra inferior */}
      <div className="mt-16 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-8 pb-24 text-xs text-muted-foreground md:pb-12">
        <MaskedLine delay={0}>
          © 2026 TRANS-P · Transporte Boutique Intermunicipal
        </MaskedLine>

        <MaskedLine delay={0.06}>
          Flota monitoreada por GPS · Embarque digital QR
        </MaskedLine>

        <button
          type="button"
          onClick={handleBackToTop}
          aria-label="Volver arriba"
          title="Volver arriba"
          className="back-to-top-btn flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-foreground text-background transition-[transform,opacity] duration-150 ease-[var(--ease-out)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </footer>
  );
}
