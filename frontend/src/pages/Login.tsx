import { type FormEvent, useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Mail,
  Phone,
  QrCode,
  ShieldCheck,
  User,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { authApi, type TipoDocumento, type Usuario } from '@/api';
import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import { getDioramaFrameUrl, TOTAL_DIORAMA_FRAMES } from '@/lib/frames';
import {
  EMAIL_DOMAIN_PATTERN,
  isValidEmail,
  sanitizeEmail,
  sanitizeLetters,
  validateEmailOnBlur,
} from '@/lib/inputValidation';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';

type AuthTab = 'login' | 'register';

const TIPOS_DOCUMENTO: readonly { value: TipoDocumento; label: string }[] = [
  { value: 'CC', label: 'CC — Cédula de ciudadanía' },
  { value: 'CE', label: 'CE — Cédula de extranjería' },
  { value: 'TI', label: 'TI — Tarjeta de identidad' },
  { value: 'PASAPORTE', label: 'Pasaporte' },
  { value: 'PPT', label: 'PPT — Permiso temporal' },
];

function sanitizePhone(raw: string): string {
  const cleaned = raw.replace(/[^0-9+\s]/g, '');
  const hasLeadingPlus = cleaned.startsWith('+');
  const withoutPlus = cleaned.replace(/\+/g, '');
  return (hasLeadingPlus ? '+' + withoutPlus : withoutPlus).slice(0, 20);
}

function validatePassword(password: string): string | null {
  if (!password.trim() || password.length < 8 || password.length > 128) {
    return 'La contraseña debe tener entre 8 y 128 caracteres.';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'La contraseña debe incluir al menos una letra y un número.';
  }
  return null;
}

interface LoginRedirectState {
  from?: string;
  reason?: 'auth-required' | 'session-expired';
}

function getSafeRedirect(
  from: string | undefined,
  rol: Usuario['rol'],
): string {
  const fallback = rol === 'ADMINISTRADOR' ? '/panel' : '/confirmacion';
  if (!from || !from.startsWith('/') || from.startsWith('//')) {
    return fallback;
  }
  if (from.startsWith('/login')) {
    return fallback;
  }
  if (from.startsWith('/panel') && rol !== 'ADMINISTRADOR') {
    return '/confirmacion';
  }
  return from;
}

export function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const redirectState = (location.state as LoginRedirectState | null) ?? null;
  const user = useAuthStore((s) => s.user);
  const authStatus = useAuthStore((s) => s.status);
  const sessionNotice = useAuthStore((s) => s.sessionNotice);
  const clearSessionNotice = useAuthStore((s) => s.clearSessionNotice);
  const login = useAuthStore((s) => s.login);
  const register = useAuthStore((s) => s.register);
  const logout = useAuthStore((s) => s.logout);

  const [tab, setTab] = useState<AuthTab>('login');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Estado de inicio de sesión y recuperación de contraseña
  const [correo, setCorreo] = useState('');
  const [correoWarning, setCorreoWarning] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [recoverMode, setRecoverMode] = useState(false);
  const [recoverCorreo, setRecoverCorreo] = useState('');
  const [recoverWarning, setRecoverWarning] = useState<string | null>(null);
  const [recoverSuccess, setRecoverSuccess] = useState<string | null>(null);

  // Estado de creación de cuenta
  const [regTipoDoc, setRegTipoDoc] = useState<TipoDocumento>('CC');
  const [regDoc, setRegDoc] = useState('');
  const [regNombres, setRegNombres] = useState('');
  const [regApellidos, setRegApellidos] = useState('');
  const [regCorreo, setRegCorreo] = useState('');
  const [regCorreoWarning, setRegCorreoWarning] = useState<string | null>(null);
  const [regTelefono, setRegTelefono] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  const handleTabChange = (nextTab: AuthTab) => {
    setTab(nextTab);
    setFormError(null);
    if (nextTab !== 'login') {
      setRecoverMode(false);
      setRecoverSuccess(null);
    }
  };

  const openRecoverMode = () => {
    setFormError(null);
    setRecoverWarning(null);
    setRecoverSuccess(null);
    setRecoverCorreo(correo);
    setRecoverMode(true);
  };

  const handleRecoverSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isValidEmail(recoverCorreo)) {
      setRecoverWarning(
        'Ingresa un correo completo con dominio (ej. nombre@gmail.com).',
      );
      return;
    }

    setFormError(null);
    setRecoverSuccess(null);
    setSubmitting(true);
    try {
      const res = await authApi.recuperar(recoverCorreo.trim().toLowerCase());
      setRecoverSuccess(
        res.mensaje ||
          'Si el correo está registrado, enviamos un enlace para restablecer tu contraseña.',
      );
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'No pudimos enviar el correo de recuperación. Intenta nuevamente.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isValidEmail(correo)) {
      setCorreoWarning(
        'Ingresa un correo completo con dominio (ej. nombre@gmail.com).',
      );
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      const loggedUser = await login({
        correo: correo.trim().toLowerCase(),
        contrasena: password,
      });
      clearSessionNotice();
      navigate(getSafeRedirect(redirectState?.from, loggedUser.rol), {
        replace: true,
      });
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'No pudimos iniciar sesión. Verifica tus credenciales.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const docClean = regDoc.replace(/[^A-Za-z0-9]/g, '');
    const nombresClean = regNombres.trim();
    const apellidosClean = regApellidos.trim();
    const telefonoClean = regTelefono.trim();

    if (docClean.length < 5) {
      setFormError('El número de documento debe tener al menos 5 caracteres.');
      return;
    }
    if (nombresClean.length < 2 || apellidosClean.length < 2) {
      setFormError('Ingresa nombres y apellidos válidos (mínimo 2 letras).');
      return;
    }
    if (!isValidEmail(regCorreo)) {
      setRegCorreoWarning(
        'Ingresa un correo completo con dominio (ej. nombre@gmail.com).',
      );
      return;
    }
    if (telefonoClean.replace(/\D/g, '').length < 7) {
      setFormError('El teléfono debe incluir al menos 7 dígitos.');
      return;
    }
    const pwdError = validatePassword(regPassword);
    if (pwdError) {
      setFormError(pwdError);
      return;
    }

    setFormError(null);
    setSubmitting(true);
    try {
      const createdUser = await register({
        tipoDocumento: regTipoDoc,
        numeroDocumento: docClean,
        nombres: nombresClean,
        apellidos: apellidosClean,
        correo: regCorreo.trim().toLowerCase(),
        telefono: telefonoClean,
        contrasena: regPassword,
      });
      clearSessionNotice();
      navigate(getSafeRedirect(redirectState?.from, createdUser.rol), {
        replace: true,
      });
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : 'No pudimos crear la cuenta. Revisa los datos.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setSubmitting(true);
    try {
      await logout();
    } finally {
      setSubmitting(false);
    }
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

        {/* Tarjeta de sesión / autenticación */}
        <BentoCard className="flex flex-col justify-between space-y-6 p-6 sm:p-8">
          {user ? (
            <div className="space-y-6">
              <div className="space-y-2">
                <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-xs font-semibold text-primary dark:text-secondary">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{user.rol}</span>
                </span>
                <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
                  Sesión activa
                </h1>
                <p className="text-sm text-muted-foreground">
                  Ingresaste como{' '}
                  <span className="font-medium text-foreground">
                    {user.nombres} {user.apellidos}
                  </span>
                  .
                </p>
              </div>

              <dl className="space-y-2 rounded-sm border border-border bg-background/50 p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">Correo</dt>
                  <dd className="font-medium text-foreground">{user.correo}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted-foreground">Documento</dt>
                  <dd className="tabular-nums font-medium text-foreground">
                    {user.tipoDocumento} {user.numeroDocumento}
                  </dd>
                </div>
              </dl>

              <div className="space-y-2.5">
                <Link
                  to={user.rol === 'ADMINISTRADOR' ? '/panel' : '/confirmacion'}
                  className="block"
                >
                  <Button
                    size="lg"
                    className="w-full border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
                  >
                    <span>
                      {user.rol === 'ADMINISTRADOR'
                        ? 'Ir al panel operativo'
                        : 'Ver mis tiquetes'}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </Link>

                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  disabled={submitting}
                  onClick={handleLogout}
                  className="w-full"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>{submitting ? 'Cerrando...' : 'Cerrar sesión'}</span>
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1">
                <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
                  {tab === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}
                </h1>
                <p className="text-sm text-muted-foreground">
                  {authStatus === 'loading'
                    ? 'Verificando tu sesión...'
                    : tab === 'login'
                      ? 'Ingresa con tu correo y contraseña registrados.'
                      : 'Regístrate para reservar sillas y gestionar tus tiquetes.'}
                </p>
              </div>

              {(redirectState?.reason === 'session-expired' ||
                sessionNotice === 'session-expired' ||
                redirectState?.reason === 'auth-required') && (
                <p
                  role="status"
                  className="rounded-sm border border-[#C5A880]/40 bg-[#C5A880]/15 px-3 py-2 text-xs text-[#856033] dark:text-[#C5A880]"
                >
                  {redirectState?.reason === 'session-expired' ||
                  sessionNotice === 'session-expired'
                    ? 'Tu sesión expiró. Inicia sesión nuevamente para continuar.'
                    : 'Inicia sesión con tu cuenta para acceder a esta sección.'}
                </p>
              )}

              <div
                role="tablist"
                aria-label="Modo de acceso"
                className="grid grid-cols-2 gap-1 rounded-full bg-muted/70 p-1"
              >
                {(
                  [
                    { id: 'login', label: 'Iniciar sesión' },
                    { id: 'register', label: 'Crear cuenta' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={tab === item.id}
                    onClick={() => handleTabChange(item.id)}
                    className={cn(
                      'cursor-pointer rounded-full py-1.5 text-xs font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
                      tab === item.id
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-foreground/80 hover:text-foreground',
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {tab === 'login' ? (
                recoverMode ? (
                  <form onSubmit={handleRecoverSubmit} className="space-y-4">
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-foreground">
                        Recuperar contraseña
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Ingresa el correo de tu cuenta y te enviaremos un enlace
                        de restablecimiento.
                      </p>
                    </div>

                    <label
                      htmlFor="recover-correo"
                      className="block space-y-1 text-xs font-medium text-muted-foreground"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                        Correo electrónico
                      </span>
                      <input
                        id="recover-correo"
                        name="recoverCorreo"
                        type="email"
                        autoComplete="email"
                        pattern={EMAIL_DOMAIN_PATTERN}
                        title="Ingresa un correo completo con dominio (ej. nombre@gmail.com)"
                        required
                        aria-invalid={Boolean(recoverWarning)}
                        value={recoverCorreo}
                        onChange={(e) => {
                          const res = sanitizeEmail(e.target.value);
                          setRecoverCorreo(res.value);
                          setRecoverWarning(res.warning);
                        }}
                        onBlur={(e) =>
                          setRecoverWarning(
                            validateEmailOnBlur(e.currentTarget.value),
                          )
                        }
                        placeholder="pasajero@correo.com"
                        className="h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      {recoverWarning && (
                        <p
                          role="alert"
                          className="pt-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                        >
                          {recoverWarning}
                        </p>
                      )}
                    </label>

                    {recoverSuccess && (
                      <p
                        role="status"
                        className="rounded-sm border border-[#84A98C]/40 bg-[#84A98C]/12 px-3 py-2 text-xs text-foreground"
                      >
                        {recoverSuccess}
                      </p>
                    )}

                    {formError && (
                      <p
                        role="alert"
                        className="rounded-sm border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300"
                      >
                        {formError}
                      </p>
                    )}

                    <div className="space-y-2">
                      <Button
                        type="submit"
                        size="lg"
                        disabled={submitting}
                        className="w-full border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
                      >
                        <span>
                          {submitting
                            ? 'Enviando enlace...'
                            : 'Enviar enlace de recuperación'}
                        </span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        disabled={submitting}
                        onClick={() => {
                          setRecoverMode(false);
                          setFormError(null);
                          setRecoverSuccess(null);
                        }}
                        className="w-full"
                      >
                        Volver a iniciar sesión
                      </Button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleLoginSubmit} className="space-y-4">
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
                        autoComplete="email"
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
                          setCorreoWarning(
                            validateEmailOnBlur(e.currentTarget.value),
                          )
                        }
                        placeholder="pasajero@correo.com"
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

                    <div className="space-y-1.5">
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
                            autoComplete="current-password"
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

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={openRecoverMode}
                          className="cursor-pointer text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline dark:hover:text-secondary"
                        >
                          ¿Olvidaste tu contraseña?
                        </button>
                      </div>
                    </div>

                    {formError && (
                      <p
                        role="alert"
                        className="rounded-sm border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300"
                      >
                        {formError}
                      </p>
                    )}

                    <Button
                      type="submit"
                      size="lg"
                      disabled={submitting}
                      className="w-full border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
                    >
                      <span>
                        {submitting ? 'Ingresando...' : 'Ingresar a mi cuenta'}
                      </span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </form>
                )
              ) : (
                <form onSubmit={handleRegisterSubmit} className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-[0.9fr_1.1fr]">
                    <label
                      htmlFor="reg-tipo-doc"
                      className="block space-y-1 text-xs font-medium text-muted-foreground"
                    >
                      <span>Tipo de documento</span>
                      <select
                        id="reg-tipo-doc"
                        value={regTipoDoc}
                        onChange={(e) =>
                          setRegTipoDoc(e.target.value as TipoDocumento)
                        }
                        className="h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {TIPOS_DOCUMENTO.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label
                      htmlFor="reg-num-doc"
                      className="block space-y-1 text-xs font-medium text-muted-foreground"
                    >
                      <span>Número de documento</span>
                      <input
                        id="reg-num-doc"
                        type="text"
                        required
                        minLength={5}
                        maxLength={30}
                        value={regDoc}
                        onChange={(e) =>
                          setRegDoc(
                            e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 30),
                          )
                        }
                        placeholder="Ej. 1020304050"
                        className="tabular-nums h-9 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label
                      htmlFor="reg-nombres"
                      className="block space-y-1 text-xs font-medium text-muted-foreground"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <User className="h-3.5 w-3.5" aria-hidden="true" />
                        Nombres
                      </span>
                      <input
                        id="reg-nombres"
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        value={regNombres}
                        onChange={(e) =>
                          setRegNombres(sanitizeLetters(e.target.value).value)
                        }
                        placeholder="Ana María"
                        className="h-9 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </label>

                    <label
                      htmlFor="reg-apellidos"
                      className="block space-y-1 text-xs font-medium text-muted-foreground"
                    >
                      <span>Apellidos</span>
                      <input
                        id="reg-apellidos"
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        value={regApellidos}
                        onChange={(e) =>
                          setRegApellidos(sanitizeLetters(e.target.value).value)
                        }
                        placeholder="Pérez Gómez"
                        className="h-9 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.2fr_0.8fr]">
                    <label
                      htmlFor="reg-correo"
                      className="block space-y-1 text-xs font-medium text-muted-foreground"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                        Correo
                      </span>
                      <input
                        id="reg-correo"
                        type="email"
                        autoComplete="email"
                        required
                        pattern={EMAIL_DOMAIN_PATTERN}
                        value={regCorreo}
                        onChange={(e) => {
                          const res = sanitizeEmail(e.target.value);
                          setRegCorreo(res.value);
                          setRegCorreoWarning(res.warning);
                        }}
                        onBlur={(e) =>
                          setRegCorreoWarning(
                            validateEmailOnBlur(e.currentTarget.value),
                          )
                        }
                        placeholder="nombre@correo.com"
                        className="h-9 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      {regCorreoWarning && (
                        <p
                          role="alert"
                          className="pt-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                        >
                          {regCorreoWarning}
                        </p>
                      )}
                    </label>

                    <label
                      htmlFor="reg-telefono"
                      className="block space-y-1 text-xs font-medium text-muted-foreground"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                        Teléfono
                      </span>
                      <input
                        id="reg-telefono"
                        type="tel"
                        required
                        minLength={7}
                        maxLength={20}
                        value={regTelefono}
                        onChange={(e) =>
                          setRegTelefono(sanitizePhone(e.target.value))
                        }
                        placeholder="300 123 4567"
                        className="tabular-nums h-9 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </label>
                  </div>

                  <label
                    htmlFor="reg-password"
                    className="block space-y-1 text-xs font-medium text-muted-foreground"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      Contraseña
                    </span>
                    <div className="relative flex items-center">
                      <input
                        id="reg-password"
                        type={showRegPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        maxLength={128}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Mínimo 8 caracteres, letra y número"
                        className="h-9 w-full rounded-sm border border-border bg-background/60 pr-10 pl-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword((prev) => !prev)}
                        aria-label={
                          showRegPassword
                            ? 'Ocultar contraseña'
                            : 'Mostrar contraseña'
                        }
                        className="absolute right-2 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        {showRegPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </label>

                  {formError && (
                    <p
                      role="alert"
                      className="rounded-sm border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300"
                    >
                      {formError}
                    </p>
                  )}

                  <Button
                    type="submit"
                    size="lg"
                    disabled={submitting}
                    className="w-full border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
                  >
                    <span>
                      {submitting ? 'Creando cuenta...' : 'Registrarme y entrar'}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </form>
              )}
            </div>
          )}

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
