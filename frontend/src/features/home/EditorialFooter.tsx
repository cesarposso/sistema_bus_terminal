import { type FormEvent, useRef, useState } from 'react';
import { ArrowRight, ArrowUp } from 'lucide-react';
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import { Link } from 'react-router-dom';

import { ScrambleText } from '@/components/ui/scramble-text';
import {
  EMAIL_DOMAIN_PATTERN,
  isValidEmail,
  sanitizeEmail,
  validateEmailOnBlur,
} from '@/lib/inputValidation';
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

const headingClass =
  'text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase';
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

  const [email, setEmail] = useState('');
  const [emailWarning, setEmailWarning] = useState<string | null>(null);
  const [subscribed, setSubscribed] = useState(false);

  const handleSubscribe = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isValidEmail(email)) {
      setEmailWarning(
        'Ingresa un correo completo con dominio (ej. nombre@gmail.com).',
      );
      return;
    }
    setSubscribed(true);
    setEmail('');
    setEmailWarning(null);
  };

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
          {/* Columna 1: Terminales y Sedes */}
          <motion.div className="space-y-4" variants={columnVariants}>
            <motion.h2 className={headingClass} variants={itemVariants}>
              <ScrambleText text="Terminales y Sedes" trigger={visible} />
            </motion.h2>
            <address className="space-y-1.5 text-sm leading-relaxed not-italic text-foreground/90">
              <motion.p variants={itemVariants}>Bogotá Salitre · Módulo Principal Piso 2</motion.p>
              <motion.p variants={itemVariants}>Medellín Norte · Módulo Ejecutivo A</motion.p>
              <motion.p variants={itemVariants}>Barranquilla Metropolitana · Puerta 4</motion.p>
              <motion.p variants={itemVariants} className="text-muted-foreground">
                Operación continua 24/7
              </motion.p>
            </address>
          </motion.div>

          {/* Columna 2: Canales de Atención y Línea Segura */}
          <motion.div className="space-y-6" variants={columnVariants}>
            <div className="space-y-3">
              <motion.h2 className={headingClass} variants={itemVariants}>
                <ScrambleText text="Canales de Atención" trigger={visible} />
              </motion.h2>
              <nav aria-label="Enlaces de servicio" className="flex flex-col items-start gap-1.5 text-sm">
                <motion.div variants={itemVariants}>
                  <Link to="/buscar" className={linkClass}>
                    Rutas y Horarios
                  </Link>
                </motion.div>
                <motion.div variants={itemVariants}>
                  <Link to="/confirmacion" className={linkClass}>
                    Mis Tiquetes
                  </Link>
                </motion.div>
                {user?.rol === 'ADMINISTRADOR' && (
                  <motion.div variants={itemVariants}>
                    <Link to="/panel" className={linkClass}>
                      Panel Operativo
                    </Link>
                  </motion.div>
                )}
              </nav>
            </div>

            <div className="space-y-1.5 text-sm">
              <motion.p className={headingClass} variants={itemVariants}>
                Línea Segura 24/7
              </motion.p>
              <motion.p className="tabular-nums font-medium" variants={itemVariants}>
                01 8000 412 890
              </motion.p>
              <motion.p className="text-muted-foreground" variants={itemVariants}>
                concierge@viajandoya.co
              </motion.p>
            </div>
          </motion.div>

          {/* Columna 3: Suscripción minimalista */}
          <motion.div className="space-y-6" variants={columnVariants}>
            <motion.h2
              className="font-display text-3xl font-semibold leading-[1.08] tracking-tight sm:text-4xl"
              variants={itemVariants}
            >
              <ScrambleText text="Recibe rutas y" trigger={visible} />
              <br />
              <ScrambleText text="tarifas exclusivas" trigger={visible} />
            </motion.h2>

            <motion.form
              variants={itemVariants}
              onSubmit={handleSubscribe}
              className="flex items-center gap-2 rounded-2xl border border-border bg-card/85 p-1.5 shadow-[var(--shadow-bento)] focus-within:ring-2 focus-within:ring-ring"
            >
              <input
                type="email"
                pattern={EMAIL_DOMAIN_PATTERN}
                title="Ingresa un correo completo con dominio (ej. nombre@gmail.com)"
                required
                value={email}
                onChange={(event) => {
                  const res = sanitizeEmail(event.target.value);
                  setEmail(res.value);
                  setEmailWarning(res.warning);
                  if (subscribed) setSubscribed(false);
                }}
                onBlur={(event) =>
                  setEmailWarning(validateEmailOnBlur(event.currentTarget.value))
                }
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
            </motion.form>

            <motion.p
              variants={itemVariants}
              role={emailWarning ? 'alert' : undefined}
              aria-live="polite"
              className={`min-h-[1.25rem] text-xs ${emailWarning ? 'font-medium text-rose-700 dark:text-rose-300' : 'text-muted-foreground'}`}
            >
              {emailWarning ??
                (subscribed
                  ? 'Registro confirmado. Recibirás nuestras aperturas de rutas y horarios.'
                  : 'Sin spam. Solo nuevas frecuencias nocturnas y actualizaciones de rutas.')}
            </motion.p>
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
        <p>© 2026 Viajando ya · Transporte Boutique Intermunicipal</p>

        <p>Flota monitoreada por GPS · Embarque digital QR</p>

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
