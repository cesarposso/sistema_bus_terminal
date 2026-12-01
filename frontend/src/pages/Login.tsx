import { type FormEvent, useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import { getDioramaFrameUrl, TOTAL_DIORAMA_FRAMES } from '@/lib/frames';
import {
  EMAIL_DOMAIN_PATTERN,
  isValidEmail,
  sanitizeEmail,
  validateEmailOnBlur,
} from '@/lib/inputValidation';
import { cn } from '@/lib/utils';

type RolAcceso = 'pasajero' | 'operador';

export function Login() {
  const navigate = useNavigate();
  const [rol, setRol] = useState<RolAcceso>('pasajero');
  const [correo, setCorreo] = useState('');
  const [correoWarning, setCorreoWarning] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isValidEmail(correo)) {
      setCorreoWarning(
        'Ingresa un correo completo con dominio (ej. nombre@gmail.com).',
      );
      return;
    }
    navigate(rol === 'operador' ? '/panel' : '/confirmacion');
  };

  return (
    <div className="mx-auto max-w-4xl py-2 sm:py-6">
      <div className="grid items-stretch gap-6 lg:grid-cols-[0.95fr_1.05fr]">
        {/* Panel visual de bienvenida Viajando ya */}
        <BentoCard className="relative flex min-h-[280px] flex-col justify-between overflow-hidden border-[#CAD2C5]/20 bg-[#2F3E46] p-6 text-[#CAD2C5] sm:p-8">
          <img
            src={getDioramaFrameUrl(TOTAL_DIORAMA_FRAMES)}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#2F3E46] via-[#2F3E46]/70 to-[#2F3E46]/45"
          />

          <div className="relative z-10 inline-flex w-fit items-center gap-2 rounded-full border border-[#CAD2C5]/25 bg-[#354F52]/75 px-3 py-1 text-xs font-medium tracking-[0.12em] uppercase backdrop-blur-md">
            <img
              src="/logo-viajando-ya.png"
              alt=""
              aria-hidden="true"
              className="h-4 w-4 object-contain brightness-0 invert"
            />
            <span>Viajando ya</span>
          </div>

          <div className="relative z-10 space-y-4">
            <div className="space-y-1.5">
              <h2 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Tu terminal, en un solo lugar.
              </h2>
              <p className="text-sm text-[#CAD2C5]/90">
                Gestiona tus pasajes QR o supervisa la ocupación de flota en
                tiempo real.
              </p>
            </div>

            <ul className="space-y-2 text-xs text-[#CAD2C5]/90">
              <li className="flex items-center gap-2">
                <QrCode
                  className="h-3.5 w-3.5 text-[#84A98C]"
                  aria-hidden="true"
                />
                <span>Pases de abordaje siempre disponibles</span>
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck
                  className="h-3.5 w-3.5 text-[#84A98C]"
                  aria-hidden="true"
                />
                <span>Acceso unificado de pasajeros y operadores</span>
              </li>
            </ul>
          </div>
        </BentoCard>

        {/* Formulario de autenticación */}
        <BentoCard className="flex flex-col justify-between space-y-6 p-6 sm:p-8">
          <div className="space-y-4">
            <div className="space-y-1">
              <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
                Iniciar sesión
              </h1>
              <p className="text-sm text-muted-foreground">
                Selecciona tu perfil para ingresar al portal (autenticación
                simulada en demo).
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Perfil de acceso"
              className="grid grid-cols-2 gap-1 rounded-full bg-muted/70 p-1"
            >
              {(
                [
                  { id: 'pasajero', label: 'Pasajero' },
                  { id: 'operador', label: 'Operador' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={rol === tab.id}
                  onClick={() => setRol(tab.id)}
                  className={cn(
                    'cursor-pointer rounded-full py-1.5 text-xs font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
                    rol === tab.id
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-foreground/80 hover:text-foreground',
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <label
                htmlFor="login-correo"
                className="block space-y-1 text-xs font-medium text-muted-foreground"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  Correo electrónico
                </span>
                <input
                  id="login-correo"
                  name="correo"
                  type="email"
                  pattern={EMAIL_DOMAIN_PATTERN}
                  title="Ingresa un correo completo con dominio (ej. nombre@gmail.com)"
                  required
                  aria-invalid={Boolean(correoWarning)}
                  value={correo}
                  onChange={(e) => {
                    const res = sanitizeEmail(e.target.value);
                    setCorreo(res.value);
                    setCorreoWarning(res.warning);
                  }}
                  onBlur={(e) =>
                    setCorreoWarning(validateEmailOnBlur(e.currentTarget.value))
                  }
                  placeholder={
                    rol === 'operador'
                      ? 'operador@viajandoya.co'
                      : 'pasajero@correo.com'
                  }
                  className="h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                {correoWarning && (
                  <p
                    role="alert"
                    className="pt-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                  >
                    {correoWarning}
                  </p>
                )}
              </label>

              <label
                htmlFor="login-password"
                className="block space-y-1 text-xs font-medium text-muted-foreground"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Contraseña
                </span>
                <div className="relative flex items-center">
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="h-10 w-full rounded-sm border border-border bg-background/60 pr-10 pl-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword
                        ? 'Ocultar contraseña'
                        : 'Mostrar contraseña'
                    }
                    className="absolute right-2 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </label>

              <Button
                type="submit"
                size="lg"
                className="w-full border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
              >
                <span>
                  {rol === 'operador'
                    ? 'Ingresar al panel operativo'
                    : 'Ingresar a mis tiquetes'}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </form>
          </div>

          <div className="flex items-center justify-between border-t border-border pt-4 text-xs text-muted-foreground">
            <span>¿Solo quieres consultar salidas?</span>
            <Link
              to="/buscar"
              className="font-medium text-foreground underline-offset-4 hover:underline dark:text-secondary"
            >
              Ver horarios
            </Link>
          </div>
        </BentoCard>
      </div>
    </div>
  );
}
