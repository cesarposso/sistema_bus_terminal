import { Armchair, Gauge, Home, Moon, Search, Sun } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { NavLink } from 'react-router-dom';

import { useThemeTransition } from '@/hooks/useThemeTransition';
import { cn } from '@/lib/utils';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

const DOCK_LINKS = [
  { to: '/', label: 'Inicio', icon: Home, end: true },
  { to: '/buscar', label: 'Buscar rutas', icon: Search, end: false },
  { to: '/asientos', label: 'Asientos', icon: Armchair, end: false },
  { to: '/panel', label: 'Panel operativo', icon: Gauge, end: false },
] as const;

interface LeftDockProps {
  visible: boolean;
}

export function LeftDock({ visible }: LeftDockProps) {
  const shouldReduceMotion = useReducedMotion();
  const { theme, toggleWithRadialTransition } = useThemeTransition();

  const themeLabel =
    theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';
  const ThemeIcon = theme === 'dark' ? Sun : Moon;

  return (
    <AnimatePresence>
      {visible && (
        <>
          {/* Dock vertical flotante alineado debajo del BrandLogo (top-6 left-6) */}
          <motion.aside
            key="left-dock-desktop"
            aria-label="Accesos rápidos"
            initial={{ opacity: 0, scale: shouldReduceMotion ? 1 : 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: shouldReduceMotion ? 1 : 0.96 }}
            transition={{ duration: 0.24, ease: EASE_OUT }}
            className="glass-island fixed top-24 left-6 z-40 hidden flex-col items-center gap-2 rounded-full p-2 md:flex"
          >
            {DOCK_LINKS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  title={item.label}
                  aria-label={item.label}
                  className={({ isActive }) =>
                    cn(
                      'flex h-10 w-10 items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
                      isActive
                        ? 'bg-primary text-primary-foreground'
                        : 'text-foreground/80 hover:bg-foreground/10 hover:text-foreground',
                    )
                  }
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </NavLink>
              );
            })}

            <div className="my-0.5 h-px w-6 bg-border" aria-hidden="true" />

            <button
              type="button"
              onClick={(event) => toggleWithRadialTransition(event)}
              aria-label={themeLabel}
              title={themeLabel}
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-foreground/85 transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-foreground/10 hover:text-foreground active:scale-[0.97]"
            >
              <ThemeIcon className="h-4 w-4" aria-hidden="true" />
            </button>
          </motion.aside>

          {/* Barra flotante compacta inferior en móvil */}
          <motion.aside
            key="left-dock-mobile"
            aria-label="Accesos rápidos móvil"
            initial={{
              opacity: 0,
              scale: shouldReduceMotion ? 1 : 0.96,
              y: shouldReduceMotion ? 0 : 8,
            }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{
              opacity: 0,
              scale: shouldReduceMotion ? 1 : 0.96,
              y: shouldReduceMotion ? 0 : 8,
            }}
            transition={{ duration: 0.24, ease: EASE_OUT }}
            className="glass-island fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full px-3 py-2 md:hidden"
          >
            {DOCK_LINKS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  aria-label={item.label}
                  className={({ isActive }) =>
                    cn(
                      'flex h-9 w-9 items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
                      isActive
                        ? 'bg-primary text-primary-foreground'
                        : 'text-foreground/80 hover:bg-foreground/10 hover:text-foreground',
                    )
                  }
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </NavLink>
              );
            })}

            <div className="mx-0.5 h-5 w-px bg-border" aria-hidden="true" />

            <button
              type="button"
              onClick={(event) => toggleWithRadialTransition(event)}
              aria-label={themeLabel}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-foreground/85 transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-foreground/10 hover:text-foreground active:scale-[0.97]"
            >
              <ThemeIcon className="h-4 w-4" aria-hidden="true" />
            </button>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
