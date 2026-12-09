import {
  type PointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Gauge,
  Home,
  type LucideIcon,
  Moon,
  Search,
  Sun,
  Ticket,
} from 'lucide-react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
import { matchPath, NavLink, useLocation, useNavigate } from 'react-router-dom';

import { useThemeTransition } from '@/hooks/useThemeTransition';
import { refract, type RefractHandle } from '@/lib/liquidGlass';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';

export interface DockNavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const DEFAULT_DOCK_LINKS: readonly DockNavItem[] = [
  { to: '/', label: 'Inicio', icon: Home, end: true },
  { to: '/buscar', label: 'Buscar rutas', icon: Search, end: false },
  { to: '/confirmacion', label: 'Mis tiquetes', icon: Ticket, end: false },
];

const PANEL_DOCK_LINK: DockNavItem = {
  to: '/panel',
  label: 'Panel operativo',
  icon: Gauge,
  end: false,
};

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

// Geometría paramétrica compartida para que el dock escale al añadir nuevas rutas.
const PILL_THICKNESS = 60;
const CORNER_R = 22;
const FIRST_CENTER = 62;
const SLOT_STEP = 54;
const NOTCH_HALF = 40;
const NOTCH_DEPTH = 26;
const ORB_SIZE = 40;
const ACTIVE_ICON_SHIFT = 32;
const ITEM_HIT_SIZE = 44;

const ORB_SPRING = { stiffness: 420, damping: 32, mass: 0.75 } as const;
const DEPTH_SPRING = { stiffness: 420, damping: 34, mass: 0.75 } as const;
const DOCK_REFRACT_OPTIONS = { strength: 64, bezel: 22, dispersion: 0.12 } as const;

function buildVerticalNotchPath(
  w: number,
  h: number,
  r: number,
  center: number,
  depth: number,
): string {
  const d = Math.max(0, depth) * NOTCH_DEPTH;
  const c = Math.max(r + NOTCH_HALF, Math.min(h - r - NOTCH_HALF, center));
  const y0 = c - NOTCH_HALF;
  const y1 = c + NOTCH_HALF;

  const rightEdge =
    d > 0.05
      ? [
          `L ${w} ${y0.toFixed(2)}`,
          `C ${w} ${(c - NOTCH_HALF * 0.45).toFixed(2)} ${(w - d).toFixed(2)} ${(c - NOTCH_HALF * 0.58).toFixed(2)} ${(w - d).toFixed(2)} ${c.toFixed(2)}`,
          `C ${(w - d).toFixed(2)} ${(c + NOTCH_HALF * 0.58).toFixed(2)} ${w} ${(c + NOTCH_HALF * 0.45).toFixed(2)} ${w} ${y1.toFixed(2)}`,
          `L ${w} ${h - r}`,
        ].join(' ')
      : `L ${w} ${h - r}`;

  return [
    `M ${r} 0`,
    `L ${w - r} 0`,
    `A ${r} ${r} 0 0 1 ${w} ${r}`,
    rightEdge,
    `A ${r} ${r} 0 0 1 ${w - r} ${h}`,
    `L ${r} ${h}`,
    `A ${r} ${r} 0 0 1 0 ${h - r}`,
    `L 0 ${r}`,
    `A ${r} ${r} 0 0 1 ${r} 0`,
    'Z',
  ].join(' ');
}

function buildHorizontalNotchPath(
  w: number,
  h: number,
  r: number,
  center: number,
  depth: number,
): string {
  const d = Math.max(0, depth) * NOTCH_DEPTH;
  const c = Math.max(r + NOTCH_HALF, Math.min(w - r - NOTCH_HALF, center));
  const x0 = c - NOTCH_HALF;
  const x1 = c + NOTCH_HALF;

  const topEdge =
    d > 0.05
      ? [
          `L ${x0.toFixed(2)} 0`,
          `C ${(c - NOTCH_HALF * 0.45).toFixed(2)} 0 ${(c - NOTCH_HALF * 0.58).toFixed(2)} ${d.toFixed(2)} ${c.toFixed(2)} ${d.toFixed(2)}`,
          `C ${(c + NOTCH_HALF * 0.58).toFixed(2)} ${d.toFixed(2)} ${(c + NOTCH_HALF * 0.45).toFixed(2)} 0 ${x1.toFixed(2)} 0`,
          `L ${w - r} 0`,
        ].join(' ')
      : `L ${w - r} 0`;

  return [
    `M ${r} 0`,
    topEdge,
    `A ${r} ${r} 0 0 1 ${w} ${r}`,
    `L ${w} ${h - r}`,
    `A ${r} ${r} 0 0 1 ${w - r} ${h}`,
    `L ${r} ${h}`,
    `A ${r} ${r} 0 0 1 0 ${h - r}`,
    `L 0 ${r}`,
    `A ${r} ${r} 0 0 1 ${r} 0`,
    'Z',
  ].join(' ');
}

interface LeftDockProps {
  visible: boolean;
  items?: readonly DockNavItem[];
  extraItems?: readonly DockNavItem[];
}

export function LeftDock({ visible, items, extraItems }: LeftDockProps) {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const { theme, toggleWithRadialTransition } = useThemeTransition();
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  const visibleDockLinks = useMemo(
    () =>
      user?.rol === 'ADMINISTRADOR'
        ? [...DEFAULT_DOCK_LINKS, PANEL_DOCK_LINK]
        : DEFAULT_DOCK_LINKS,
    [user?.rol],
  );

  const navItems =
    items ??
    (extraItems && extraItems.length > 0
      ? [...visibleDockLinks, ...extraItems]
      : visibleDockLinks);

  const activeIndex = navItems.findIndex((item) =>
    Boolean(matchPath({ path: item.to, end: Boolean(item.end) }, location.pathname)),
  );

  const lastNavCenter =
    FIRST_CENTER + Math.max(0, navItems.length - 1) * SLOT_STEP;
  const dividerPos = lastNavCenter + 46;
  const themeCenter = dividerPos + 30;
  const totalLength = themeCenter + 38;

  const rawCenter = useMotionValue(
    activeIndex >= 0 ? FIRST_CENTER + activeIndex * SLOT_STEP : FIRST_CENTER,
  );
  const rawDepth = useMotionValue(activeIndex >= 0 ? 1 : 0);

  const springCenter = useSpring(rawCenter, ORB_SPRING);
  const springDepth = useSpring(rawDepth, DEPTH_SPRING);

  const orbPos = useTransform(springCenter, (c) => c - ORB_SIZE / 2);
  const orbScale = useTransform(springDepth, [0, 1], [0.72, 1]);

  const [dragPreviewIndex, setDragPreviewIndex] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<{
    pointerId: number;
    axis: 'y' | 'x';
    startClient: number;
    startCenter: number;
  } | null>(null);

  const desktopClipRef = useRef<SVGPathElement | null>(null);
  const desktopRimRef = useRef<SVGPathElement | null>(null);
  const desktopGlassRef = useRef<HTMLDivElement | null>(null);
  const mobileClipRef = useRef<SVGPathElement | null>(null);
  const mobileRimRef = useRef<SVGPathElement | null>(null);
  const mobileGlassRef = useRef<HTMLDivElement | null>(null);

  const syncNotchPaths = useCallback(
    (center: number, depth: number) => {
      const verticalD = buildVerticalNotchPath(
        PILL_THICKNESS,
        totalLength,
        CORNER_R,
        center,
        depth,
      );
      desktopClipRef.current?.setAttribute('d', verticalD);
      desktopRimRef.current?.setAttribute('d', verticalD);

      const horizontalD = buildHorizontalNotchPath(
        totalLength,
        PILL_THICKNESS,
        CORNER_R,
        center,
        depth,
      );
      mobileClipRef.current?.setAttribute('d', horizontalD);
      mobileRimRef.current?.setAttribute('d', horizontalD);
    },
    [totalLength],
  );

  useLayoutEffect(() => {
    if (!visible) return;
    syncNotchPaths(springCenter.get(), springDepth.get());
  }, [visible, springCenter, springDepth, syncNotchPaths]);

  useEffect(() => {
    if (!visible) return;
    const handles: RefractHandle[] = [];
    if (desktopGlassRef.current) {
      handles.push(refract(desktopGlassRef.current, DOCK_REFRACT_OPTIONS));
    }
    if (mobileGlassRef.current) {
      handles.push(refract(mobileGlassRef.current, DOCK_REFRACT_OPTIONS));
    }
    return () => {
      for (const h of handles) h.destroy();
    };
  }, [visible]);

  useEffect(() => {
    if (dragRef.current) return;
    const targetDepth = activeIndex >= 0 ? 1 : 0;
    const targetCenter =
      activeIndex >= 0
        ? FIRST_CENTER + activeIndex * SLOT_STEP
        : springCenter.get();

    if (shouldReduceMotion) {
      rawCenter.jump(targetCenter);
      springCenter.jump(targetCenter);
      rawDepth.jump(targetDepth);
      springDepth.jump(targetDepth);
      syncNotchPaths(targetCenter, targetDepth);
      return;
    }

    if (activeIndex >= 0) {
      rawCenter.set(targetCenter);
    }
    rawDepth.set(targetDepth);
  }, [
    activeIndex,
    navItems.length,
    rawCenter,
    rawDepth,
    shouldReduceMotion,
    springCenter,
    springDepth,
    syncNotchPaths,
  ]);

  useMotionValueEvent(springCenter, 'change', (latest) => {
    syncNotchPaths(latest, springDepth.get());
  });

  useMotionValueEvent(springDepth, 'change', (latest) => {
    syncNotchPaths(springCenter.get(), latest);
  });

  const startOrbDrag = (
    event: PointerEvent<HTMLDivElement>,
    axis: 'y' | 'x',
  ) => {
    if (activeIndex < 0 || navItems.length <= 1) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      axis,
      startClient: axis === 'y' ? event.clientY : event.clientX,
      startCenter: springCenter.get(),
    };
    setIsDragging(true);
    setDragPreviewIndex(activeIndex);
  };

  const handleOrbPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    const currentClient = drag.axis === 'y' ? event.clientY : event.clientX;
    const delta = currentClient - drag.startClient;
    const clamped = Math.max(
      FIRST_CENTER,
      Math.min(lastNavCenter, drag.startCenter + delta),
    );

    rawCenter.jump(clamped);
    springCenter.jump(clamped);
    syncNotchPaths(clamped, 1);

    const nearest = Math.max(
      0,
      Math.min(
        navItems.length - 1,
        Math.round((clamped - FIRST_CENTER) / SLOT_STEP),
      ),
    );
    setDragPreviewIndex((prev) => (prev === nearest ? prev : nearest));
  };

  const finishOrbDrag = (
    event: PointerEvent<HTMLDivElement>,
    commit: boolean,
  ) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    const nearest = Math.max(
      0,
      Math.min(
        navItems.length - 1,
        Math.round((springCenter.get() - FIRST_CENTER) / SLOT_STEP),
      ),
    );
    const targetIdx = commit ? nearest : activeIndex;

    dragRef.current = null;
    setIsDragging(false);
    setDragPreviewIndex(null);

    const fallbackIdx = targetIdx >= 0 ? targetIdx : 0;
    const snapCenter = FIRST_CENTER + fallbackIdx * SLOT_STEP;

    if (shouldReduceMotion) {
      rawCenter.jump(snapCenter);
      springCenter.jump(snapCenter);
      syncNotchPaths(snapCenter, activeIndex >= 0 ? 1 : 0);
    } else {
      rawCenter.set(snapCenter);
    }

    if (commit && targetIdx >= 0 && targetIdx !== activeIndex && navItems[targetIdx]) {
      navigate(navItems[targetIdx].to);
    }
  };

  const displayIndex = dragPreviewIndex ?? activeIndex;
  const ActiveOrbIcon =
    displayIndex >= 0 ? (navItems[displayIndex]?.icon ?? null) : null;

  const themeLabel =
    theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';
  const ThemeIcon = theme === 'dark' ? Sun : Moon;

  const orbDesktopLeft = PILL_THICKNESS / 2 + ACTIVE_ICON_SHIFT - ORB_SIZE / 2;
  const orbMobileTop = PILL_THICKNESS / 2 - ACTIVE_ICON_SHIFT - ORB_SIZE / 2;

  return (
    <AnimatePresence>
      {visible && (
        <>
          {/* Dock vertical liquid-glass a la izquierda (escritorio) */}
          <motion.aside
            key="left-dock-desktop"
            data-tour="nav-dock"
            aria-label="Accesos rápidos"
            initial={{ opacity: 0, scale: shouldReduceMotion ? 1 : 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: shouldReduceMotion ? 1 : 0.96 }}
            transition={{ duration: shouldReduceMotion ? 0.12 : 0.24, ease: EASE_OUT }}
            style={{
              width: PILL_THICKNESS,
              height: totalLength,
              marginTop: -totalLength / 2,
            }}
            className="fixed top-1/2 left-6 z-40 hidden select-none md:block"
          >
            {/* Definición de recorte dinámico para el vidrio esmerilado */}
            <svg
              width={0}
              height={0}
              aria-hidden="true"
              className="pointer-events-none absolute"
            >
              <defs>
                <clipPath id="left-dock-clip-desktop" clipPathUnits="userSpaceOnUse">
                  <path ref={desktopClipRef} />
                </clipPath>
              </defs>
            </svg>

            {/* Cuerpo glassy recortado con muesca cóncava */}
            <div
              ref={desktopGlassRef}
              style={{
                clipPath: 'url(#left-dock-clip-desktop)',
                borderRadius: CORNER_R,
              }}
              className="liquid-glass pointer-events-none absolute inset-0"
            />

            {/* Borde especular SVG que acompaña exactamente la curva */}
            <svg
              width={PILL_THICKNESS}
              height={totalLength}
              viewBox={`0 0 ${PILL_THICKNESS} ${totalLength}`}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-visible"
            >
              <defs>
                <linearGradient id="left-dock-rim-desktop" x1="0" y1="0" x2="1" y2="1">
                  <stop
                    offset="0%"
                    stopColor={
                      theme === 'dark'
                        ? 'rgba(255, 255, 255, 0.34)'
                        : 'rgba(255, 255, 255, 0.92)'
                    }
                  />
                  <stop
                    offset="55%"
                    stopColor={
                      theme === 'dark'
                        ? 'rgba(255, 255, 255, 0.10)'
                        : 'rgba(255, 255, 255, 0.25)'
                    }
                  />
                  <stop
                    offset="100%"
                    stopColor={
                      theme === 'dark'
                        ? 'rgba(255, 255, 255, 0.20)'
                        : 'rgba(15, 25, 45, 0.14)'
                    }
                  />
                </linearGradient>
              </defs>
              <path
                ref={desktopRimRef}
                fill="none"
                stroke="url(#left-dock-rim-desktop)"
                strokeWidth="1.1"
                style={{
                  filter:
                    theme === 'dark'
                      ? 'drop-shadow(0 14px 28px rgba(0, 0, 0, 0.42))'
                      : 'drop-shadow(0 12px 24px rgba(10, 20, 40, 0.24))',
                }}
              />
            </svg>

            {/* Orbe flotante esmeralda de cristal líquido arrastrable */}
            <motion.div
              role="slider"
              aria-label="Selector arrastrable de sección"
              aria-orientation="vertical"
              aria-valuemin={1}
              aria-valuemax={navItems.length}
              aria-valuenow={displayIndex >= 0 ? displayIndex + 1 : undefined}
              title={
                activeIndex >= 0
                  ? 'Arrastra para cambiar de sección'
                  : undefined
              }
              onPointerDown={(e) => startOrbDrag(e, 'y')}
              onPointerMove={handleOrbPointerMove}
              onPointerUp={(e) => finishOrbDrag(e, true)}
              onPointerCancel={(e) => finishOrbDrag(e, false)}
              style={{
                width: ORB_SIZE,
                height: ORB_SIZE,
                left: orbDesktopLeft,
                y: orbPos,
                opacity: springDepth,
                scale: orbScale,
              }}
              className={cn(
                'absolute top-0 z-30 flex touch-none items-center justify-center rounded-full border border-[#B7D8C9]/50 bg-[radial-gradient(circle_at_30%_26%,rgba(148,188,160,0.52),rgba(55,89,83,0.64)_60%,rgba(24,42,44,0.74))] shadow-[0_10px_24px_-4px_rgba(12,30,28,0.45),inset_0_1px_1.5px_rgba(255,255,255,0.52)] backdrop-blur-md',
                activeIndex >= 0
                  ? isDragging
                    ? 'pointer-events-auto cursor-grabbing'
                    : 'pointer-events-auto cursor-grab'
                  : 'pointer-events-none',
              )}
            >
              {ActiveOrbIcon && (
                <ActiveOrbIcon
                  className="pointer-events-none h-[18px] w-[18px] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]"
                  aria-hidden="true"
                />
              )}
            </motion.div>

            {/* Enlaces de navegación */}
            {navItems.map((item, idx) => {
              const Icon = item.icon;
              const isHiddenInOrb = idx === displayIndex;
              const top = FIRST_CENTER + idx * SLOT_STEP - ITEM_HIT_SIZE / 2;

              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  title={item.label}
                  aria-label={item.label}
                  style={{
                    top,
                    left: (PILL_THICKNESS - ITEM_HIT_SIZE) / 2,
                    width: ITEM_HIT_SIZE,
                    height: ITEM_HIT_SIZE,
                  }}
                  className="absolute z-20 flex touch-manipulation items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    className={cn(
                      'pointer-events-none flex items-center justify-center transition-opacity duration-150 ease-[var(--ease-out)]',
                      isHiddenInOrb
                        ? 'opacity-0'
                        : 'text-foreground/85 opacity-100 hover:text-foreground',
                    )}
                  >
                    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                </NavLink>
              );
            })}

            {/* Separador paramétrico */}
            <div
              aria-hidden="true"
              style={{ top: dividerPos, left: 16, right: 16 }}
              className="pointer-events-none absolute h-px bg-border"
            />

            {/* Botón de tema */}
            <button
              type="button"
              onClick={(event) => toggleWithRadialTransition(event)}
              aria-label={themeLabel}
              title={themeLabel}
              style={{
                top: themeCenter - ITEM_HIT_SIZE / 2,
                left: (PILL_THICKNESS - ITEM_HIT_SIZE) / 2,
                width: ITEM_HIT_SIZE,
                height: ITEM_HIT_SIZE,
              }}
              className="absolute z-20 flex cursor-pointer touch-manipulation items-center justify-center rounded-full text-foreground/85 transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-foreground/10 hover:text-foreground active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ThemeIcon className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          </motion.aside>

          {/* Barra inferior liquid-glass en móvil */}
          <motion.aside
            key="left-dock-mobile"
            data-tour="nav-dock"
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
            transition={{ duration: shouldReduceMotion ? 0.12 : 0.24, ease: EASE_OUT }}
            style={{ width: totalLength, height: PILL_THICKNESS }}
            className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-40 origin-bottom -translate-x-1/2 select-none max-[360px]:scale-[0.88] md:hidden"
          >
            <svg
              width={0}
              height={0}
              aria-hidden="true"
              className="pointer-events-none absolute"
            >
              <defs>
                <clipPath id="left-dock-clip-mobile" clipPathUnits="userSpaceOnUse">
                  <path ref={mobileClipRef} />
                </clipPath>
              </defs>
            </svg>

            <div
              ref={mobileGlassRef}
              style={{
                clipPath: 'url(#left-dock-clip-mobile)',
                borderRadius: CORNER_R,
              }}
              className="liquid-glass pointer-events-none absolute inset-0"
            />

            <svg
              width={totalLength}
              height={PILL_THICKNESS}
              viewBox={`0 0 ${totalLength} ${PILL_THICKNESS}`}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-visible"
            >
              <defs>
                <linearGradient id="left-dock-rim-mobile" x1="0" y1="0" x2="1" y2="1">
                  <stop
                    offset="0%"
                    stopColor={
                      theme === 'dark'
                        ? 'rgba(255, 255, 255, 0.34)'
                        : 'rgba(255, 255, 255, 0.92)'
                    }
                  />
                  <stop
                    offset="55%"
                    stopColor={
                      theme === 'dark'
                        ? 'rgba(255, 255, 255, 0.10)'
                        : 'rgba(255, 255, 255, 0.25)'
                    }
                  />
                  <stop
                    offset="100%"
                    stopColor={
                      theme === 'dark'
                        ? 'rgba(255, 255, 255, 0.20)'
                        : 'rgba(15, 25, 45, 0.14)'
                    }
                  />
                </linearGradient>
              </defs>
              <path
                ref={mobileRimRef}
                fill="none"
                stroke="url(#left-dock-rim-mobile)"
                strokeWidth="1.1"
                style={{
                  filter:
                    theme === 'dark'
                      ? 'drop-shadow(0 14px 28px rgba(0, 0, 0, 0.42))'
                      : 'drop-shadow(0 12px 24px rgba(10, 20, 40, 0.24))',
                }}
              />
            </svg>

            <motion.div
              role="slider"
              aria-label="Selector arrastrable de sección"
              aria-orientation="horizontal"
              aria-valuemin={1}
              aria-valuemax={navItems.length}
              aria-valuenow={displayIndex >= 0 ? displayIndex + 1 : undefined}
              onPointerDown={(e) => startOrbDrag(e, 'x')}
              onPointerMove={handleOrbPointerMove}
              onPointerUp={(e) => finishOrbDrag(e, true)}
              onPointerCancel={(e) => finishOrbDrag(e, false)}
              style={{
                width: ORB_SIZE,
                height: ORB_SIZE,
                top: orbMobileTop,
                x: orbPos,
                opacity: springDepth,
                scale: orbScale,
              }}
              className={cn(
                'absolute left-0 z-30 flex touch-none items-center justify-center rounded-full border border-[#B7D8C9]/50 bg-[radial-gradient(circle_at_30%_26%,rgba(148,188,160,0.52),rgba(55,89,83,0.64)_60%,rgba(24,42,44,0.74))] shadow-[0_10px_24px_-4px_rgba(12,30,28,0.45),inset_0_1px_1.5px_rgba(255,255,255,0.52)] backdrop-blur-md',
                activeIndex >= 0
                  ? isDragging
                    ? 'pointer-events-auto cursor-grabbing'
                    : 'pointer-events-auto cursor-grab'
                  : 'pointer-events-none',
              )}
            >
              {ActiveOrbIcon && (
                <ActiveOrbIcon
                  className="pointer-events-none h-[18px] w-[18px] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]"
                  aria-hidden="true"
                />
              )}
            </motion.div>

            {navItems.map((item, idx) => {
              const Icon = item.icon;
              const isHiddenInOrb = idx === displayIndex;
              const left = FIRST_CENTER + idx * SLOT_STEP - ITEM_HIT_SIZE / 2;

              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  aria-label={item.label}
                  style={{
                    left,
                    top: (PILL_THICKNESS - ITEM_HIT_SIZE) / 2,
                    width: ITEM_HIT_SIZE,
                    height: ITEM_HIT_SIZE,
                  }}
                  className="absolute z-20 flex touch-manipulation items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    className={cn(
                      'pointer-events-none flex items-center justify-center transition-opacity duration-150 ease-[var(--ease-out)]',
                      isHiddenInOrb
                        ? 'opacity-0'
                        : 'text-foreground/85 opacity-100 hover:text-foreground',
                    )}
                  >
                    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                </NavLink>
              );
            })}

            <div
              aria-hidden="true"
              style={{ left: dividerPos, top: 15, bottom: 15 }}
              className="pointer-events-none absolute w-px bg-border"
            />

            <button
              type="button"
              onClick={(event) => toggleWithRadialTransition(event)}
              aria-label={themeLabel}
              style={{
                left: themeCenter - ITEM_HIT_SIZE / 2,
                top: (PILL_THICKNESS - ITEM_HIT_SIZE) / 2,
                width: ITEM_HIT_SIZE,
                height: ITEM_HIT_SIZE,
              }}
              className="absolute z-20 flex cursor-pointer touch-manipulation items-center justify-center rounded-full text-foreground/85 transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-foreground/10 hover:text-foreground active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ThemeIcon className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
