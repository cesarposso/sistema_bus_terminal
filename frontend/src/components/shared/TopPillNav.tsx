import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut, ShieldCheck, Ticket } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';

import { refract } from '@/lib/liquidGlass';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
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
            className="liquid-glass flex items-center justify-between gap-1 rounded-full px-1.5 py-1 sm:px-3 sm:py-1.5"
          >
            <div className="flex min-w-0 items-center gap-0.5 sm:gap-1">
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  cn(
                    'whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] sm:px-3 sm:text-xs',
                    isActive
                      ? 'bg-primary text-primary-foreground'
                      : 'text-foreground/85 hover:bg-foreground/10 hover:text-foreground',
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
                    'inline-flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] sm:px-3 sm:text-xs',
                    servicesOpen
                      ? 'bg-foreground/12 text-foreground'
                      : 'text-foreground/85 hover:bg-foreground/10 hover:text-foreground',
                  )}
                >
                  <span>Servicios</span>
                  <ChevronDown
                    className={cn(
                      'h-3.5 w-3.5 shrink-0 transition-transform duration-150 ease-[var(--ease-out)]',
                      servicesOpen && 'rotate-180',
                    )}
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
                        scale: shouldReduceMotion ? 1 : 0.96,
                      }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{
                        opacity: 0,
                        scale: shouldReduceMotion ? 1 : 0.96,
                      }}
                      transition={{ duration: 0.16, ease: EASE_OUT }}
                      className="glass-island absolute top-full left-0 mt-2.5 w-[min(16rem,calc(100vw-2rem))] origin-top rounded-[22px] p-2"
                    >
                      {SERVICE_ITEMS.map((item) => {
                        const Icon = item.icon;
                        return (
                          <Link
                            key={item.label}
                            role="menuitem"
                            to={item.to}
                            onClick={() => setOpenRouteKey(null)}
                            className="flex items-start gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors duration-150 ease-[var(--ease-out)] hover:bg-foreground/10"
                          >
                            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary dark:text-secondary">
                              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                            </span>
                            <span>
                              <span className="block text-xs font-semibold text-foreground">
                                {item.label}
                              </span>
                              <span className="block text-[11px] text-muted-foreground">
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
                      'hidden rounded-full px-3 py-1.5 text-xs font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] sm:inline-flex',
                      isActive
                        ? 'bg-primary text-primary-foreground'
                        : 'text-foreground/85 hover:bg-foreground/10 hover:text-foreground',
                    )
                  }
                >
                  Mis Tiquetes
                </NavLink>
              )}

              {user?.rol === 'ADMINISTRADOR' && (
                <NavLink
                  to="/panel"
                  className={({ isActive }) =>
                    cn(
                      'whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97] sm:px-3 sm:text-xs',
                      isActive
                        ? 'bg-primary text-primary-foreground'
                        : 'text-foreground/85 hover:bg-foreground/10 hover:text-foreground',
                    )
                  }
                >
                  Panel
                </NavLink>
              )}
            </div>

            {user ? (
              <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                <Link
                  to={user.rol === 'ADMINISTRADOR' ? '/panel' : '/confirmacion'}
                  className="max-w-[70px] truncate rounded-full border border-secondary/35 bg-primary px-2.5 py-1.5 text-[11px] font-medium text-primary-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97] sm:max-w-[110px] sm:px-3 sm:text-xs"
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
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-1.5 text-[11px] font-medium text-foreground/85 transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-foreground/10 hover:text-foreground active:scale-[0.97] sm:px-2.5 sm:text-xs"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Salir</span>
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                className="shrink-0 whitespace-nowrap rounded-full border border-secondary/35 bg-primary px-3 py-1.5 text-[11px] font-medium text-primary-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[var(--primary-hover)] active:scale-[0.97] sm:px-4 sm:text-xs"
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
