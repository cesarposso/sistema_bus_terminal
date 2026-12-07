import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  MapPin,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { createPortal } from 'react-dom';

import { getLocalDateIso } from '@/lib/date';
import { cn } from '@/lib/utils';
import type { Ciudad } from '@/types';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

interface PopoverCoords {
  top: number;
  left: number;
  width: number;
  placement: 'top' | 'bottom';
}

export interface PopoverDropdownProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  triggerRef: RefObject<HTMLElement | null>;
  preferredMinWidth?: number;
  estimatedHeight?: number;
  panelId?: string;
  panelRole?: 'listbox' | 'dialog';
  panelAriaLabel: string;
  className?: string;
  children: ReactNode;
}

/**
 * Base compartida para selectores desplegables (ciudades y calendario).
 * Usa portal en document.body para no recortarse en contenedores overflow-hidden
 * y voltea automáticamente hacia arriba o abajo según el espacio disponible.
 */
export function PopoverDropdown({
  open,
  onOpenChange,
  triggerRef,
  preferredMinWidth = 220,
  estimatedHeight = 290,
  panelId,
  panelRole = 'dialog',
  panelAriaLabel,
  className,
  children,
}: PopoverDropdownProps) {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 12;
    const gap = 8;

    const panelW = Math.min(
      Math.max(rect.width, preferredMinWidth),
      viewportW - margin * 2,
    );

    const spaceBelow = viewportH - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openAbove =
      spaceBelow < estimatedHeight && spaceAbove > spaceBelow;

    const left = Math.max(
      margin,
      Math.min(rect.left, viewportW - panelW - margin),
    );
    const top = openAbove ? rect.top - gap : rect.bottom + gap;

    setCoords({
      top,
      left,
      width: panelW,
      placement: openAbove ? 'top' : 'bottom',
    });
  }, [estimatedHeight, preferredMinWidth, triggerRef]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const handleReposition = () => updatePosition();

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      onOpenChange(false);
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onOpenChange(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [onOpenChange, open, triggerRef, updatePosition]);

  if (typeof document === 'undefined') return null;

  const isTop = coords?.placement === 'top';
  const offsetY = shouldReduceMotion ? 0 : isTop ? 6 : -6;

  return createPortal(
    <AnimatePresence>
      {open && coords && (
        <div
          style={{
            position: 'fixed',
            top: coords.top,
            left: coords.left,
            width: coords.width,
            transform: isTop ? 'translateY(-100%)' : undefined,
          }}
          className="z-[75]"
        >
          <motion.div
            ref={panelRef}
            id={panelId}
            role={panelRole}
            aria-label={panelAriaLabel}
            style={{
              transformOrigin: isTop ? 'bottom center' : 'top center',
            }}
            initial={{
              opacity: 0,
              scale: shouldReduceMotion ? 1 : 0.96,
              y: offsetY,
            }}
            animate={{
              opacity: 1,
              scale: 1,
              y: 0,
              transition: {
                duration: shouldReduceMotion ? 0.12 : 0.2,
                ease: EASE_OUT,
              },
            }}
            exit={{
              opacity: 0,
              scale: shouldReduceMotion ? 1 : 0.96,
              y: offsetY,
              transition: {
                duration: shouldReduceMotion ? 0.1 : 0.16,
                ease: EASE_OUT,
              },
            }}
            className={cn(
              'overflow-hidden rounded-[16px] border border-border bg-popover/95 text-popover-foreground shadow-[var(--shadow-island)] backdrop-blur-xl will-change-transform',
              className,
            )}
          >
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* ================================================================ CITY SELECT */

function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export interface CitySelectPopoverProps {
  id?: string;
  label: string;
  placeholder?: string;
  value: string;
  cities: readonly Ciudad[];
  onChange: (cityName: string) => void;
  triggerClassName?: string;
}

export function CitySelectPopover({
  id,
  label,
  placeholder = 'Selecciona una ciudad',
  value,
  cities,
  onChange,
  triggerClassName,
}: CitySelectPopoverProps) {
  const autoId = useId();
  const listboxId = `${id ?? autoId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const interactionModeRef = useRef<'keyboard' | 'pointer'>('keyboard');

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const selectedIndex = useMemo(() => {
    const q = normalizeSearch(value);
    if (!q) return -1;
    return cities.findIndex((c) => normalizeSearch(c.nombre) === q);
  }, [cities, value]);

  const openMenu = useCallback(
    (initialIdx?: number) => {
      if (cities.length === 0) return;
      const idx =
        initialIdx !== undefined
          ? initialIdx
          : selectedIndex >= 0
            ? selectedIndex
            : 0;
      interactionModeRef.current = 'keyboard';
      setActiveIndex(idx);
      setOpen(true);
    },
    [cities.length, selectedIndex],
  );

  useEffect(() => {
    if (!open || interactionModeRef.current !== 'keyboard') return;
    const raf = window.requestAnimationFrame(() => {
      const target = optionRefs.current[activeIndex];
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeIndex, open]);

  const selectCity = useCallback(
    (cityName: string) => {
      onChange(cityName);
      setOpen(false);
      triggerRef.current?.focus();
    },
    [onChange],
  );

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    interactionModeRef.current = 'keyboard';
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (open && cities.length > 0) {
        setActiveIndex((prev) => (prev + 1) % cities.length);
      } else {
        openMenu(selectedIndex >= 0 ? selectedIndex : 0);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (open && cities.length > 0) {
        setActiveIndex((prev) => (prev - 1 + cities.length) % cities.length);
      } else {
        openMenu(selectedIndex >= 0 ? selectedIndex : cities.length - 1);
      }
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (open) {
        setOpen(false);
      } else {
        openMenu();
      }
    }
  };

  const handleListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (cities.length === 0) return;
    interactionModeRef.current = 'keyboard';

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % cities.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + cities.length) % cities.length);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(cities.length - 1);
    } else if (event.key === 'Tab') {
      setOpen(false);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      const char = normalizeSearch(event.key);
      if (/[a-z]/.test(char)) {
        const start = (activeIndex + 1) % cities.length;
        for (let offset = 0; offset < cities.length; offset++) {
          const idx = (start + offset) % cities.length;
          if (normalizeSearch(cities[idx].nombre).startsWith(char)) {
            setActiveIndex(idx);
            break;
          }
        }
      }
    }
  };

  return (
    <div className="space-y-1">
      <span className="flex items-center gap-1.5 text-xs font-medium text-foreground/85">
        <MapPin className="h-3.5 w-3.5 text-primary dark:text-secondary" aria-hidden="true" />
        {label}
      </span>

      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          'flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-sm border border-border bg-card/85 px-3 text-left text-sm text-card-foreground transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] hover:border-primary/45 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          open && 'border-primary ring-2 ring-ring/40',
          triggerClassName,
        )}
      >
        <span className={cn('truncate', !value && 'text-muted-foreground')}>
          {value || placeholder}
        </span>
        <ChevronDown
          className={cn(
            'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-[var(--ease-out)]',
            open && 'rotate-180 text-primary dark:text-secondary',
          )}
          aria-hidden="true"
        />
      </button>

      <PopoverDropdown
        open={open}
        onOpenChange={setOpen}
        triggerRef={triggerRef}
        preferredMinWidth={230}
        estimatedHeight={280}
        panelId={listboxId}
        panelRole="listbox"
        panelAriaLabel={`Seleccionar ${label.toLowerCase()}`}
      >
        <div
          onKeyDown={handleListKeyDown}
          className="max-h-64 overflow-y-auto overscroll-contain p-1.5"
        >
          {cities.map((ciudad, index) => {
            const isSelected = index === selectedIndex;
            return (
              <button
                key={ciudad.idCiudad}
                ref={(el) => {
                  optionRefs.current[index] = el;
                }}
                type="button"
                role="option"
                aria-selected={isSelected}
                tabIndex={index === activeIndex ? 0 : -1}
                onMouseEnter={() => {
                  interactionModeRef.current = 'pointer';
                  setActiveIndex(index);
                }}
                onClick={() => selectCity(ciudad.nombre)}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-2 rounded-[12px] px-3 py-2 text-left transition-colors duration-150 ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isSelected
                    ? 'bg-primary text-primary-foreground'
                    : index === activeIndex
                      ? 'bg-muted text-foreground'
                      : 'text-popover-foreground hover:bg-muted/80',
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium leading-tight">
                    {ciudad.nombre}
                  </span>
                  {ciudad.departamento && (
                    <span
                      className={cn(
                        'block truncate text-[11px] leading-tight',
                        isSelected
                          ? 'text-primary-foreground/80'
                          : 'text-muted-foreground',
                      )}
                    >
                      {ciudad.departamento}
                    </span>
                  )}
                </span>
                {isSelected && (
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </PopoverDropdown>
    </div>
  );
}

/* ================================================================ DATE PICKER */

const WEEKDAYS_ES = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'] as const;
const MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

function parseIsoLocal(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

function toIsoLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function formatDateLabel(iso: string): string {
  const parsed = parseIsoLocal(iso);
  if (!parsed) return 'Selecciona una fecha';
  const raw = parsed.toLocaleDateString('es-CO', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

interface CalendarCell {
  date: Date;
  iso: string;
  inCurrentMonth: boolean;
}

function buildMonthGrid(year: number, month: number): CalendarCell[] {
  const firstOfMonth = new Date(year, month, 1);
  // Lunes = 0 ... Domingo = 6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;
  const gridStart = new Date(year, month, 1 - startOffset);

  return Array.from({ length: 42 }, (_, idx) => {
    const d = addDays(gridStart, idx);
    return {
      date: d,
      iso: toIsoLocal(d),
      inCurrentMonth: d.getMonth() === month,
    };
  });
}

export interface DatePickerPopoverProps {
  id?: string;
  ariaLabel?: string;
  placeholder?: string;
  value: string;
  minDate?: string;
  allowClear?: boolean;
  onChange: (isoDate: string) => void;
  triggerClassName?: string;
}

export function DatePickerPopover({
  id,
  ariaLabel = 'Fecha de salida',
  placeholder = 'Selecciona una fecha',
  value,
  minDate,
  allowClear = false,
  onChange,
  triggerClassName,
}: DatePickerPopoverProps) {
  const autoId = useId();
  const dialogId = `${id ?? autoId}-calendar`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const dayRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const todayIso = getLocalDateIso(0);
  const [open, setOpen] = useState(false);

  const initialAnchor = useMemo(
    () => parseIsoLocal(value) ?? parseIsoLocal(todayIso) ?? new Date(),
    [todayIso, value],
  );

  const [viewYear, setViewYear] = useState(() => initialAnchor.getFullYear());
  const [viewMonth, setViewMonth] = useState(() => initialAnchor.getMonth());
  const [focusedIso, setFocusedIso] = useState(() =>
    parseIsoLocal(value) ? value : todayIso,
  );

  const openCalendar = useCallback(() => {
    const anchor = parseIsoLocal(value) ?? parseIsoLocal(todayIso) ?? new Date();
    setViewYear(anchor.getFullYear());
    setViewMonth(anchor.getMonth());
    setFocusedIso(toIsoLocal(anchor));
    setOpen(true);
  }, [todayIso, value]);

  const cells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewMonth, viewYear],
  );

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(() => {
      dayRefs.current[focusedIso]?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [focusedIso, open, viewMonth, viewYear]);

  const shiftMonth = useCallback(
    (delta: number) => {
      const nextDate = new Date(viewYear, viewMonth + delta, 1);
      const nextIso = toIsoLocal(nextDate);
      setViewYear(nextDate.getFullYear());
      setViewMonth(nextDate.getMonth());
      setFocusedIso(minDate && nextIso < minDate ? minDate : nextIso);
    },
    [minDate, viewMonth, viewYear],
  );

  const shiftYear = useCallback(
    (delta: number) => {
      const nextDate = new Date(viewYear + delta, viewMonth, 1);
      const nextIso = toIsoLocal(nextDate);
      setViewYear(nextDate.getFullYear());
      setViewMonth(nextDate.getMonth());
      setFocusedIso(minDate && nextIso < minDate ? minDate : nextIso);
    },
    [minDate, viewMonth, viewYear],
  );

  const moveFocusByDays = useCallback(
    (deltaDays: number) => {
      const current = parseIsoLocal(focusedIso) ?? new Date();
      let next = addDays(current, deltaDays);
      if (minDate && toIsoLocal(next) < minDate) {
        if (deltaDays > 0) {
          next = parseIsoLocal(minDate) ?? next;
        } else {
          return;
        }
      }
      setViewYear(next.getFullYear());
      setViewMonth(next.getMonth());
      setFocusedIso(toIsoLocal(next));
    },
    [focusedIso, minDate],
  );

  const selectDate = useCallback(
    (iso: string) => {
      if (minDate && iso < minDate) return;
      onChange(iso);
      setOpen(false);
      triggerRef.current?.focus();
    },
    [minDate, onChange],
  );

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (open) {
        setOpen(false);
      } else {
        openCalendar();
      }
    }
  };

  const handleGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        moveFocusByDays(-1);
        break;
      case 'ArrowRight':
        event.preventDefault();
        moveFocusByDays(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        moveFocusByDays(-7);
        break;
      case 'ArrowDown':
        event.preventDefault();
        moveFocusByDays(7);
        break;
      case 'PageUp':
        event.preventDefault();
        shiftMonth(-1);
        break;
      case 'PageDown':
        event.preventDefault();
        shiftMonth(1);
        break;
      case 'Home': {
        event.preventDefault();
        const cur = parseIsoLocal(focusedIso) ?? new Date();
        const offset = (cur.getDay() + 6) % 7;
        moveFocusByDays(-offset);
        break;
      }
      case 'End': {
        event.preventDefault();
        const cur = parseIsoLocal(focusedIso) ?? new Date();
        const offset = 6 - ((cur.getDay() + 6) % 7);
        moveFocusByDays(offset);
        break;
      }
      case 'Tab':
        setOpen(false);
        break;
      default:
        break;
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={dialogId}
        onClick={() => (open ? setOpen(false) : openCalendar())}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          'tabular-nums flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-sm border border-border bg-card/85 px-3 text-left text-sm text-card-foreground transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] hover:border-primary/45 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          open && 'border-primary ring-2 ring-ring/40',
          triggerClassName,
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Calendar
            className="h-3.5 w-3.5 shrink-0 text-primary dark:text-secondary"
            aria-hidden="true"
          />
          <span
            className={cn('truncate', !value && 'text-muted-foreground')}
          >
            {value ? formatDateLabel(value) : placeholder}
          </span>
        </span>
        <ChevronDown
          className={cn(
            'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-[var(--ease-out)]',
            open && 'rotate-180 text-primary dark:text-secondary',
          )}
          aria-hidden="true"
        />
      </button>

      <PopoverDropdown
        open={open}
        onOpenChange={setOpen}
        triggerRef={triggerRef}
        preferredMinWidth={292}
        estimatedHeight={330}
        panelId={dialogId}
        panelRole="dialog"
        panelAriaLabel="Selector de fecha"
        className="p-3"
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => shiftYear(-1)}
                aria-label="Año anterior"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-foreground/70 transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-muted hover:text-foreground active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronsLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Mes anterior"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-foreground/80 transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-muted active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <span className="font-display text-sm font-semibold tracking-tight">
              {MONTHS_ES[viewMonth]} {viewYear}
            </span>

            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Mes siguiente"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-foreground/80 transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-muted active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => shiftYear(1)}
                aria-label="Año siguiente"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-foreground/70 transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-muted hover:text-foreground active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ChevronsRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div
            role="grid"
            aria-label={`${MONTHS_ES[viewMonth]} ${viewYear}`}
            onKeyDown={handleGridKeyDown}
            className="space-y-1"
          >
            <div role="row" className="grid grid-cols-7 text-center">
              {WEEKDAYS_ES.map((day) => (
                <span
                  key={day}
                  role="columnheader"
                  className="py-1 text-[11px] font-semibold text-muted-foreground"
                >
                  {day}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-0.5">
              {cells.map((cell) => {
                const isSelected = cell.iso === value;
                const isToday = cell.iso === todayIso;
                const isDisabled = Boolean(minDate && cell.iso < minDate);
                const isFocused = cell.iso === focusedIso;

                return (
                  <button
                    key={cell.iso}
                    ref={(el) => {
                      dayRefs.current[cell.iso] = el;
                    }}
                    type="button"
                    disabled={isDisabled}
                    tabIndex={isFocused ? 0 : -1}
                    aria-label={formatDateLabel(cell.iso)}
                    aria-pressed={isSelected}
                    onClick={() => selectDate(cell.iso)}
                    className={cn(
                      'tabular-nums flex h-8 w-full cursor-pointer items-center justify-center rounded-[10px] text-xs font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-35',
                      isSelected
                        ? 'bg-primary font-semibold text-primary-foreground shadow-sm'
                        : cell.inCurrentMonth
                          ? 'text-popover-foreground hover:bg-muted'
                          : 'text-muted-foreground/55 hover:bg-muted/60',
                      isToday &&
                        !isSelected &&
                        'ring-1 ring-primary/60 dark:ring-secondary/70',
                    )}
                  >
                    {cell.date.getDate()}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-border pt-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={Boolean(minDate && todayIso < minDate)}
                onClick={() => selectDate(todayIso)}
                className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium text-primary transition-colors duration-150 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 dark:text-secondary"
              >
                Hoy
              </button>
              <button
                type="button"
                onClick={() => selectDate(getLocalDateIso(1))}
                className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium text-foreground/80 transition-colors duration-150 hover:bg-muted"
              >
                Mañana
              </button>
            </div>
            {allowClear && value && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
              >
                Limpiar
              </button>
            )}
          </div>
        </div>
      </PopoverDropdown>
    </>
  );
}

/* ================================================================ GENERIC SELECT */

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
}

export interface SelectPopoverProps<T extends string = string> {
  id?: string;
  ariaLabel: string;
  placeholder?: string;
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  triggerClassName?: string;
}

export function SelectPopover<T extends string = string>({
  id,
  ariaLabel,
  placeholder = 'Selecciona una opción',
  value,
  options,
  onChange,
  disabled = false,
  triggerClassName,
}: SelectPopoverProps<T>) {
  const autoId = useId();
  const listboxId = `${id ?? autoId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const interactionModeRef = useRef<'keyboard' | 'pointer'>('keyboard');

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const selectedIndex = useMemo(
    () => options.findIndex((opt) => opt.value === value),
    [options, value],
  );
  const selectedLabel =
    selectedIndex >= 0 ? options[selectedIndex].label : '';

  const openMenu = useCallback(
    (initialIdx?: number) => {
      if (disabled || options.length === 0) return;
      const idx =
        initialIdx !== undefined
          ? initialIdx
          : selectedIndex >= 0
            ? selectedIndex
            : 0;
      interactionModeRef.current = 'keyboard';
      setActiveIndex(idx);
      setOpen(true);
    },
    [disabled, options.length, selectedIndex],
  );

  useEffect(() => {
    if (!open || interactionModeRef.current !== 'keyboard') return;
    const raf = window.requestAnimationFrame(() => {
      const target = optionRefs.current[activeIndex];
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeIndex, open]);

  const selectOption = useCallback(
    (nextValue: T) => {
      onChange(nextValue);
      setOpen(false);
      triggerRef.current?.focus();
    },
    [onChange],
  );

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    interactionModeRef.current = 'keyboard';
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (open && options.length > 0) {
        setActiveIndex((prev) => (prev + 1) % options.length);
      } else {
        openMenu(selectedIndex >= 0 ? selectedIndex : 0);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (open && options.length > 0) {
        setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
      } else {
        openMenu(selectedIndex >= 0 ? selectedIndex : options.length - 1);
      }
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (open) {
        setOpen(false);
      } else {
        openMenu();
      }
    }
  };

  const handleListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (options.length === 0) return;
    interactionModeRef.current = 'keyboard';

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % options.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(options.length - 1);
    } else if (event.key === 'Tab') {
      setOpen(false);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      const char = normalizeSearch(event.key);
      if (/[a-z0-9]/.test(char)) {
        const start = (activeIndex + 1) % options.length;
        for (let offset = 0; offset < options.length; offset++) {
          const idx = (start + offset) % options.length;
          if (normalizeSearch(options[idx].label).startsWith(char)) {
            setActiveIndex(idx);
            break;
          }
        }
      }
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          'flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-sm border border-border bg-background/60 px-3 text-left text-sm text-foreground transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] hover:border-primary/45 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60',
          open && 'border-primary ring-2 ring-ring/40',
          triggerClassName,
        )}
      >
        <span
          className={cn('truncate', !selectedLabel && 'text-muted-foreground')}
        >
          {selectedLabel || placeholder}
        </span>
        <ChevronDown
          className={cn(
            'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-[var(--ease-out)]',
            open && 'rotate-180 text-primary dark:text-secondary',
          )}
          aria-hidden="true"
        />
      </button>

      <PopoverDropdown
        open={open}
        onOpenChange={setOpen}
        triggerRef={triggerRef}
        preferredMinWidth={200}
        estimatedHeight={Math.min(280, options.length * 44 + 16)}
        panelId={listboxId}
        panelRole="listbox"
        panelAriaLabel={`Seleccionar ${ariaLabel.toLowerCase()}`}
      >
        <div
          onKeyDown={handleListKeyDown}
          className="max-h-64 overflow-y-auto overscroll-contain p-1.5"
        >
          {options.map((option, index) => {
            const isSelected = index === selectedIndex;
            return (
              <button
                key={option.value}
                ref={(el) => {
                  optionRefs.current[index] = el;
                }}
                type="button"
                role="option"
                aria-selected={isSelected}
                tabIndex={index === activeIndex ? 0 : -1}
                onMouseEnter={() => {
                  interactionModeRef.current = 'pointer';
                  setActiveIndex(index);
                }}
                onClick={() => selectOption(option.value)}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-2 rounded-[12px] px-3 py-2 text-left text-sm transition-colors duration-150 ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isSelected
                    ? 'bg-primary font-medium text-primary-foreground'
                    : index === activeIndex
                      ? 'bg-muted text-foreground'
                      : 'text-popover-foreground hover:bg-muted/80',
                )}
              >
                <span className="truncate">{option.label}</span>
                {isSelected && (
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </PopoverDropdown>
    </>
  );
}

/* ================================================================ COMBOBOX */

export interface ComboboxSuggestion {
  value: string;
  subtitle?: string;
}

export interface ComboboxPopoverProps {
  id?: string;
  name?: string;
  ariaLabel: string;
  placeholder?: string;
  required?: boolean;
  value: string;
  suggestions: readonly ComboboxSuggestion[];
  onChange: (value: string) => void;
  inputClassName?: string;
}

export function ComboboxPopover({
  id,
  name,
  ariaLabel,
  placeholder,
  required = false,
  value,
  suggestions,
  onChange,
  inputClassName,
}: ComboboxPopoverProps) {
  const autoId = useId();
  const listboxId = `${id ?? autoId}-listbox`;
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const filtered = useMemo(() => {
    const q = normalizeSearch(value.trim());
    if (!q) return suggestions;
    const exactMatch = suggestions.some((s) => normalizeSearch(s.value) === q);
    if (exactMatch) return suggestions;
    return suggestions.filter(
      (s) =>
        normalizeSearch(s.value).includes(q) ||
        (s.subtitle ? normalizeSearch(s.subtitle).includes(q) : false),
    );
  }, [suggestions, value]);

  const safeActiveIndex =
    filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0;

  const pickSuggestion = useCallback(
    (nextValue: string) => {
      onChange(nextValue);
      setOpen(false);
      inputRef.current?.focus();
    },
    [onChange],
  );

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(0);
      } else if (filtered.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filtered.length);
      }
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (open && filtered.length > 0) {
        setActiveIndex(
          (prev) => (prev - 1 + filtered.length) % filtered.length,
        );
      }
    } else if (event.key === 'Enter' && open && filtered.length > 0) {
      const picked = filtered[safeActiveIndex];
      if (picked && normalizeSearch(picked.value) !== normalizeSearch(value.trim())) {
        event.preventDefault();
        pickSuggestion(picked.value);
      } else {
        setOpen(false);
      }
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <>
      <div ref={wrapperRef} className="relative flex items-center">
        <input
          ref={inputRef}
          id={id}
          name={name}
          type="text"
          role="combobox"
          autoComplete="off"
          required={required}
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-expanded={open && filtered.length > 0}
          aria-controls={listboxId}
          placeholder={placeholder}
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setActiveIndex(0);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className={cn(
            'h-10 w-full rounded-sm border border-border bg-background/60 pr-8 pl-3 text-sm text-foreground transition-[border-color,background-color] duration-150 ease-[var(--ease-out)] hover:border-primary/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            open && filtered.length > 0 && 'border-primary',
            inputClassName,
          )}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Desplegar opciones de ${ariaLabel.toLowerCase()}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setOpen((prev) => !prev);
            inputRef.current?.focus();
          }}
          className="absolute right-1.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 hover:bg-muted/70 hover:text-foreground"
        >
          <ChevronDown
            className={cn(
              'h-3.5 w-3.5 transition-transform duration-200 ease-[var(--ease-out)]',
              open &&
                filtered.length > 0 &&
                'rotate-180 text-primary dark:text-secondary',
            )}
            aria-hidden="true"
          />
        </button>
      </div>

      <PopoverDropdown
        open={open && filtered.length > 0}
        onOpenChange={setOpen}
        triggerRef={wrapperRef}
        preferredMinWidth={200}
        estimatedHeight={Math.min(260, filtered.length * 46 + 16)}
        panelId={listboxId}
        panelRole="listbox"
        panelAriaLabel={`Sugerencias de ${ariaLabel.toLowerCase()}`}
      >
        <div className="max-h-60 overflow-y-auto overscroll-contain p-1.5">
          {filtered.map((item, index) => {
            const isSelected =
              normalizeSearch(item.value) === normalizeSearch(value.trim());
            return (
              <button
                key={item.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => pickSuggestion(item.value)}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-2 rounded-[12px] px-3 py-2 text-left transition-colors duration-150 ease-[var(--ease-out)]',
                  isSelected
                    ? 'bg-primary text-primary-foreground'
                    : index === safeActiveIndex
                      ? 'bg-muted text-foreground'
                      : 'text-popover-foreground hover:bg-muted/80',
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium leading-tight">
                    {item.value}
                  </span>
                  {item.subtitle && (
                    <span
                      className={cn(
                        'block truncate text-[11px] leading-tight',
                        isSelected
                          ? 'text-primary-foreground/80'
                          : 'text-muted-foreground',
                      )}
                    >
                      {item.subtitle}
                    </span>
                  )}
                </span>
                {isSelected && (
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </PopoverDropdown>
    </>
  );
}

/* ================================================================ TIME PICKER */

const HOURS_24 = Array.from({ length: 24 }, (_, i) =>
  String(i).padStart(2, '0'),
);
const MINUTES_STEP = [
  '00',
  '05',
  '10',
  '15',
  '20',
  '25',
  '30',
  '35',
  '40',
  '45',
  '50',
  '55',
] as const;

function formatTime12h(hhmm: string): string {
  const parts = hhmm.split(':');
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm || '09:00 a. m.';
  const period = h >= 12 ? 'p. m.' : 'a. m.';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

export interface TimePickerPopoverProps {
  id?: string;
  ariaLabel?: string;
  value: string;
  onChange: (hhmm: string) => void;
  triggerClassName?: string;
}

export function TimePickerPopover({
  id,
  ariaLabel = 'Hora de salida',
  value,
  onChange,
  triggerClassName,
}: TimePickerPopoverProps) {
  const autoId = useId();
  const dialogId = `${id ?? autoId}-time`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);

  const [rawH = '09', rawM = '00'] = value.split(':');
  const currentHour = rawH.padStart(2, '0');
  const currentMin = rawM.padStart(2, '0');

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={dialogId}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          'tabular-nums flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-sm border border-border bg-background/60 px-3 text-left text-sm text-foreground transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] hover:border-primary/45 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          open && 'border-primary ring-2 ring-ring/40',
          triggerClassName,
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Clock
            className="h-3.5 w-3.5 shrink-0 text-primary dark:text-secondary"
            aria-hidden="true"
          />
          <span className="truncate">{formatTime12h(value)}</span>
        </span>
        <ChevronDown
          className={cn(
            'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-[var(--ease-out)]',
            open && 'rotate-180 text-primary dark:text-secondary',
          )}
          aria-hidden="true"
        />
      </button>

      <PopoverDropdown
        open={open}
        onOpenChange={setOpen}
        triggerRef={triggerRef}
        preferredMinWidth={210}
        estimatedHeight={250}
        panelId={dialogId}
        panelRole="dialog"
        panelAriaLabel={`Seleccionar ${ariaLabel.toLowerCase()}`}
        className="p-2"
      >
        <div className="grid grid-cols-2 gap-1.5">
          <div>
            <p className="px-2 pb-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
              Hora
            </p>
            <div className="max-h-48 space-y-0.5 overflow-y-auto overscroll-contain pr-0.5">
              {HOURS_24.map((h) => {
                const selected = h === currentHour;
                return (
                  <button
                    key={h}
                    type="button"
                    onClick={() => onChange(`${h}:${currentMin}`)}
                    className={cn(
                      'tabular-nums flex w-full cursor-pointer items-center justify-between rounded-[10px] px-2.5 py-1.5 text-xs font-medium transition-colors duration-150',
                      selected
                        ? 'bg-primary text-primary-foreground'
                        : 'text-popover-foreground hover:bg-muted',
                    )}
                  >
                    <span>{formatTime12h(`${h}:00`).replace(':00', '')}</span>
                    {selected && (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="px-2 pb-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
              Min
            </p>
            <div className="max-h-48 space-y-0.5 overflow-y-auto overscroll-contain pr-0.5">
              {MINUTES_STEP.map((m) => {
                const selected = m === currentMin;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      onChange(`${currentHour}:${m}`);
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                    className={cn(
                      'tabular-nums flex w-full cursor-pointer items-center justify-between rounded-[10px] px-2.5 py-1.5 text-xs font-medium transition-colors duration-150',
                      selected
                        ? 'bg-primary text-primary-foreground'
                        : 'text-popover-foreground hover:bg-muted',
                    )}
                  >
                    <span>:{m}</span>
                    {selected && (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </PopoverDropdown>
    </>
  );
}
