import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut, ShieldCheck, Ticket } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';

import { refract } from '@/lib/liquidGlass';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
const TOP_PILL_REFRACT_OPTIONS = { strength: 48, bezel: 16, dispersion: 0.12 } as const;

const SERVICE_ITEMS = [
  {
    to: '/buscar',
    label: 'Pasajes',
    description: 'Rutas intermunicipales y horarios',
    icon: Ticket,
  },
  {
    to: '/#servicios',
    label: 'Cómo funciona',
    description: 'Sillas, pago en línea y reembolsos',
    icon: ShieldCheck,
  },
] as const;

interface TopPillNavProps {
  visible: boolean;
}

export function TopPillNav({ visible }: TopPillNavProps) {
  const shouldReduceMotion = useReducedMotion();
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const routeKey = `${location.pathname}${location.search}${location.hash}`;
  const [openRouteKey, setOpenRouteKey] = useState<string | null>(null);
  const servicesOpen = openRouteKey === routeKey;
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!visible || !navRef.current) return;
    const handle = refract(navRef.current, TOP_PILL_REFRACT_OPTIONS);
    return () => handle.destroy();
  }, [visible]);

  useEffect(() => {
    if (!servicesOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenRouteKey(null);
      }
    };

    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setOpenRouteKey(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [servicesOpen]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.header
          key="top-pill-nav"
          initial={{
            opacity: 0,
            scale: shouldReduceMotion ? 1 : 0.96,
            y: shouldReduceMotion ? 0 : -8,
          }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{
            opacity: 0,
            scale: shouldReduceMotion ? 1 : 0.96,
            y: shouldReduceMotion ? 0 : -6,
          }}
          transition={{ duration: 0.26, ease: EASE_OUT }}
          className="fixed top-12 left-1/2 z-40 w-[min(94vw,560px)] -translate-x-1/2 lg:top-5 lg:w-[min(56vw,560px)]"
        >
          <nav
            ref={navRef}
            data-tour="nav-top"
            aria-label="Navegación principal"
            className="liquid-glass flex items-center justify-between gap-1 rounded-xl px-2 py-1.5 sm:px-2.5"
          >
            <div className="flex min-w-0 items-center gap-1">
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  cn(
                    'whitespace-nowrap rounded-sm px-2.5 py-1.5 text-xs font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] sm:px-3',
                    isActive
                      ? 'bg-primary text-primary-foreground'
                      : 'text-foreground/85 hover:bg-foreground/8 hover:text-foreground',
                  )
                }
              >
                Inicio
              </NavLink>

              <div ref={dropdownRef} className="relative">
                <button
                  type="button"
                  aria-expanded={servicesOpen}
                  aria-haspopup="menu"
                  onClick={() =>
                    setOpenRouteKey((prev) =>
                      prev === routeKey ? null : routeKey,
                    )
                  }
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-sm px-2.5 py-1.5 text-xs font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] sm:px-3',
                    servicesOpen
                      ? 'bg-foreground/10 text-foreground'
                      : 'text-foreground/85 hover:bg-foreground/8 hover:text-foreground',
                  )}
                >
                  <span>Servicios</span>
                  <ChevronDown
                    className={cn(
                      'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-[var(--ease-out)]',
                      servicesOpen && 'rotate-180',
                    )}
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                </button>

                <AnimatePresence>
                  {servicesOpen && (
                    <motion.div
                      role="menu"
                      aria-label="Servicios disponibles"
                      initial={{
                        opacity: 0,
                        y: shouldReduceMotion ? 0 : -4,
                      }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{
                        opacity: 0,
                        y: shouldReduceMotion ? 0 : -4,
                      }}
                      transition={{ duration: 0.16, ease: EASE_OUT }}
                      className="glass-island absolute top-full left-0 mt-2 w-[min(16rem,calc(100vw-2rem))] origin-top rounded-lg p-2"
                    >
                      {SERVICE_ITEMS.map((item) => {
                        const Icon = item.icon;
                        return (
                          <Link
                            key={item.label}
                            role="menuitem"
                            to={item.to}
                            onClick={() => setOpenRouteKey(null)}
                            className="flex items-start gap-2.5 rounded-sm px-3 py-2 text-left transition-colors duration-150 ease-[var(--ease-out)] hover:bg-foreground/8"
                          >
                            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-muted text-muted-foreground">
                              <Icon className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                            </span>
                            <span>
                              <span className="block text-xs font-medium text-foreground">
                                {item.label}
                              </span>
                              <span className="block text-xs text-muted-foreground">
                                {item.description}
                              </span>
                            </span>
                          </Link>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {user && (
                <NavLink
                  to="/confirmacion"
                  className={({ isActive }) =>
                    cn(
                      'hidden rounded-sm px-3 py-1.5 text-xs font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] sm:inline-flex',
                      isActive
                        ? 'bg-primary text-primary-foreground'
                        : 'text-foreground/85 hover:bg-foreground/8 hover:text-foreground',
                    )
                  }
                >
                  Mis tiquetes
                </NavLink>
              )}

              {user?.rol === 'ADMINISTRADOR' && (
                <NavLink
                  to="/panel"
                  className={({ isActive }) =>
                    cn(
                      'whitespace-nowrap rounded-sm px-2.5 py-1.5 text-xs font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] sm:px-3',
                      isActive
                        ? 'bg-primary text-primary-foreground'
                        : 'text-foreground/85 hover:bg-foreground/8 hover:text-foreground',
                    )
                  }
                >
                  Panel
                </NavLink>
              )}
            </div>

            {user ? (
              <div className="flex shrink-0 items-center gap-1">
                <Link
                  to={user.rol === 'ADMINISTRADOR' ? '/panel' : '/confirmacion'}
                  className="max-w-[72px] truncate rounded-sm border border-border bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97] sm:max-w-[112px] sm:px-3"
                  title={`${user.nombres} ${user.apellidos}`}
                >
                  {user.nombres.trim().split(/\s+/)[0] || user.nombres}
                </Link>
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    navigate('/');
                  }}
                  aria-label="Cerrar sesión"
                  title="Cerrar sesión"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-sm px-2 py-1.5 text-xs font-medium text-foreground/85 transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-foreground/8 hover:text-foreground active:scale-[0.97] sm:px-2.5"
                >
                  <LogOut className="h-4 w-4 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
                  <span className="hidden sm:inline">Salir</span>
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                className="shrink-0 whitespace-nowrap rounded-sm border border-border bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97] sm:px-4"
              >
                Acceder
              </Link>
            )}
          </nav>
        </motion.header>
      )}
    </AnimatePresence>
  );
}
