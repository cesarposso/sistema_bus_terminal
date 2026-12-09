import { useRef, useState } from 'react';
import { ArrowRight, ArrowUp } from 'lucide-react';
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { ScrambleText } from '@/components/ui/scramble-text';
import { useAuthStore } from '@/store/auth.store';

const gridVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.1 } },
};

const columnVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.06 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 8 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.4, ease: 'easeOut' as const },
  },
};

const headingClass = 'text-xs font-medium text-muted-foreground';
const linkClass =
  'inline-block underline-offset-4 transition-colors duration-150 hover:text-primary hover:underline dark:hover:text-secondary';

export function EditorialFooter() {
  const user = useAuthStore((s) => s.user);
  const containerRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start 65%', 'end 90%'],
  });
  const curtainHeight = useTransform(scrollYProgress, [0, 1], ['100%', '0%']);
  const shouldReduceMotion = useReducedMotion();
  const reduceMotion = Boolean(shouldReduceMotion);

  const [revealText, setRevealText] = useState(false);
  useMotionValueEvent(scrollYProgress, 'change', (latest) => {
    if (latest > 0.75 && !revealText) setRevealText(true);
  });
  const visible = revealText || reduceMotion;

  const handleBackToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  };

  return (
    <footer>
      <div ref={containerRef} className="relative border-t border-border py-16">
        <motion.div
          className="grid gap-12 md:grid-cols-[1fr_1fr_1.45fr]"
          variants={gridVariants}
          initial="hidden"
          animate={visible ? 'visible' : 'hidden'}
        >
          {/* Columna 1: Cobertura */}
          <motion.div className="space-y-4" variants={columnVariants}>
            <motion.h2 className={headingClass} variants={itemVariants}>
              <ScrambleText text="Cobertura intercity" trigger={visible} />
            </motion.h2>
            <address className="space-y-1.5 text-sm leading-relaxed not-italic text-foreground/90">
              <motion.p variants={itemVariants}>Bogotá · Medellín · Cali</motion.p>
              <motion.p variants={itemVariants}>Barranquilla · Cartagena · Bucaramanga</motion.p>
              <motion.p variants={itemVariants}>Montería · Valledupar</motion.p>
              <motion.p variants={itemVariants} className="text-muted-foreground">
                Salidas programadas y embarque digital
              </motion.p>
            </address>
          </motion.div>

          {/* Columna 2: Canales de atención */}
          <motion.div className="space-y-6" variants={columnVariants}>
            <div className="space-y-3">
              <motion.h2 className={headingClass} variants={itemVariants}>
                <ScrambleText text="Canales de atención" trigger={visible} />
              </motion.h2>
              <nav aria-label="Enlaces de servicio" className="flex flex-col items-start gap-1.5 text-sm">
                <motion.div variants={itemVariants}>
                  <Link to="/buscar" className={linkClass}>
                    Rutas y horarios
                  </Link>
                </motion.div>
                <motion.div variants={itemVariants}>
                  <Link to="/confirmacion" className={linkClass}>
                    Mis tiquetes
                  </Link>
                </motion.div>
                {user?.rol === 'ADMINISTRADOR' && (
                  <motion.div variants={itemVariants}>
                    <Link to="/panel" className={linkClass}>
                      Panel operativo
                    </Link>
                  </motion.div>
                )}
              </nav>
            </div>

            <div className="space-y-1.5 text-sm">
              <motion.p className={headingClass} variants={itemVariants}>
                Soporte por correo
              </motion.p>
              <motion.p variants={itemVariants}>
                <a
                  href="mailto:viajandoya24@gmail.com"
                  className="text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
                >
                  viajandoya24@gmail.com
                </a>
              </motion.p>
            </div>
          </motion.div>

          {/* Columna 3: Acción directa */}
          <motion.div className="space-y-5" variants={columnVariants}>
            <motion.h2
              className="font-display text-3xl font-semibold leading-[1.08] tracking-tight sm:text-4xl"
              variants={itemVariants}
            >
              <ScrambleText text="Reserva tu" trigger={visible} />
              <br />
              <ScrambleText text="próximo viaje" trigger={visible} />
            </motion.h2>

            <motion.p
              variants={itemVariants}
              className="max-w-sm text-sm text-muted-foreground"
            >
              Consulta salidas activas, elige tu silla en el mapa del bus y
              descarga tu pasabordo con código QR al instante.
            </motion.p>

            <motion.div variants={itemVariants} className="flex flex-wrap items-center gap-3">
              <Link to="/buscar">
                <Button className="border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]">
                  <span>Buscar horarios</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
              <Link to={user ? '/confirmacion' : '/login'}>
                <Button variant="outline">
                  <span>{user ? 'Mis tiquetes' : 'Iniciar sesión'}</span>
                </Button>
              </Link>
            </motion.div>
          </motion.div>
        </motion.div>

        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10 border-t border-border bg-background"
          style={{ height: reduceMotion ? '0%' : curtainHeight }}
        />
      </div>

      {/* Barra inferior */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-8 pb-24 text-xs text-muted-foreground md:pb-12">
        <p>© 2026 Viajando ya · Transporte intermunicipal</p>

        <p>Embarque digital con código QR</p>

        <button
          type="button"
          onClick={handleBackToTop}
          aria-label="Volver arriba"
          title="Volver arriba"
          className="back-to-top-btn flex h-10 w-10 cursor-pointer items-center justify-center rounded-sm bg-foreground text-background transition-[transform,opacity] duration-150 ease-[var(--ease-out)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <ArrowUp className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </footer>
  );
}
