import {
  type FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Clock,
  Filter,
  MapPin,
  Search,
  Users,
} from 'lucide-react';
import { motion, useInView, useReducedMotion, type Variants } from 'motion/react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';

import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import { useOnboardingStore } from '@/features/onboarding/onboarding.store';
import { useBuscarViajes, useCiudades } from '@/hooks/useViajes';
import {
  computeDurationMinutes,
  formatDuration,
  formatTimeShort,
  getLocalDateIso,
} from '@/lib/date';
import { getDioramaFrameUrl, TOTAL_DIORAMA_FRAMES } from '@/lib/frames';
import { sanitizeLetters } from '@/lib/inputValidation';
import { cn } from '@/lib/utils';
import { ciudadesMock } from '@/mocks/data/ciudades';
import type { ClaseServicio, Viaje } from '@/types';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const BUSCAR_INTRO_SESSION_KEY = 'transp-buscar-intro-seen';
const BUS_DURATION_MS = 950;
const TITLE_TRIGGER_MS = 320;
const CONTENT_TRIGGER_MS = 580;
const CARD_OFFSET_PX = 20;

function hasSeenBuscarIntro(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.sessionStorage.getItem(BUSCAR_INTRO_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function markBuscarIntroSeen(): void {
  try {
    window.sessionStorage.setItem(BUSCAR_INTRO_SESSION_KEY, '1');
  } catch {
    // Ignora errores de sessionStorage en contextos restringidos.
  }
}

type IntroPhase = 'bus' | 'title' | 'blocks' | 'static';

const blockVariants: Variants = {
  hidden: { opacity: 0, y: 18, scale: 0.96 },
  shown: { opacity: 1, y: 0, scale: 1 },
};

type FranjaHoraria = 'todos' | 'manana' | 'tarde' | 'noche';
type OrdenViaje = 'precio-asc' | 'precio-desc' | 'salida-asc';

const FRANJAS: { id: FranjaHoraria; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'manana', label: 'Mañana (05–11h)' },
  { id: 'tarde', label: 'Tarde (12–17h)' },
  { id: 'noche', label: 'Noche (18–23h)' },
];

const CLASES: ('Todas' | ClaseServicio)[] = [
  'Todas',
  'Clásico',
  'Preferencial',
  'VIP Diamante',
];

function matchesFranja(isoDate: string, franja: FranjaHoraria): boolean {
  if (franja === 'todos') return true;
  const hour = new Date(isoDate).getHours();
  if (franja === 'manana') return hour >= 5 && hour < 12;
  if (franja === 'tarde') return hour >= 12 && hour < 18;
  return hour >= 18 || hour < 5;
}

function getArrivalTimeShort(isoDate: string, durationMin?: number): string {
  if (!durationMin) return '--:--';
  const start = new Date(isoDate).getTime();
  if (Number.isNaN(start)) return '--:--';
  return formatTimeShort(new Date(start + durationMin * 60_000).toISOString());
}

function toBogotaDateIso(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return isoDate.slice(0, 10);
  return parsed.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

interface ViajeCardProps {
  viaje: Viaje;
  index: number;
  pasajeros: number;
  showBlocks: boolean;
  reduceMotion: boolean;
}

function ViajeCard({
  viaje,
  index,
  pasajeros,
  showBlocks,
  reduceMotion,
}: ViajeCardProps) {
  const itemRef = useRef<HTMLLIElement | null>(null);
  // Se observa el <li> sin transform para evitar disparos dobles en el borde del viewport.
  const isInView = useInView(itemRef, {
    once: false,
    amount: 0.2,
    margin: '30px 0px 30px 0px',
  });

  const tieneCupos = viaje.cuposDisponibles !== undefined;
  const cupos = viaje.cuposDisponibles ?? 0;
  const cupoCritico = tieneCupos && cupos <= 4;
  const duracionMin =
    viaje.duracionMin ??
    computeDurationMinutes(
      viaje.fechaHoraSalida,
      viaje.fechaHoraLlegadaEstimada,
    );
  const totalEstimado = viaje.precio * pasajeros;
  const seatsUrl = `/asientos?viaje=${viaje.idViaje}&pasajeros=${pasajeros}`;
  const offsetX = index % 2 === 0 ? -CARD_OFFSET_PX : CARD_OFFSET_PX;
  const visible = reduceMotion || (showBlocks && isInView);

  return (
    <li ref={itemRef}>
      <motion.div
        initial={
          reduceMotion ? false : { opacity: 0, x: offsetX, scale: 0.97 }
        }
        animate={
          visible
            ? { opacity: 1, x: 0, scale: 1 }
            : { opacity: 0, x: offsetX, scale: 0.97 }
        }
        transition={
          reduceMotion
            ? { duration: 0 }
            : {
              duration: visible ? 0.32 : 0.15,
              ease: EASE_OUT,
            }
        }
      >
        <BentoCard className="interactive-hover grid items-center gap-6 p-6 md:grid-cols-[1.2fr_1fr_auto]">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-secondary/25 px-3 py-0.5 text-xs font-medium text-foreground">
                {viaje.claseServicio ?? 'Estándar'}
              </span>
              {viaje.placaBus && (
                <span className="tabular-nums text-xs text-muted-foreground">
                  Bus {viaje.placaBus}
                </span>
              )}
              <span
                className={cn(
                  'tabular-nums rounded-full px-2.5 py-0.5 text-xs font-medium',
                  cupoCritico
                    ? 'bg-destructive/15 text-destructive'
                    : tieneCupos
                      ? 'bg-muted text-foreground/85'
                      : 'bg-[#84A98C]/15 text-[#354F52] dark:text-[#84A98C]',
                )}
              >
                {tieneCupos
                  ? `${cupos} ${cupos === 1 ? 'silla libre' : 'sillas libres'}`
                  : 'Disponible'}
              </span>
            </div>

            <h2 className="font-display text-xl font-semibold">
              {viaje.origen} → {viaje.destino}
            </h2>

            {viaje.amenidades && viaje.amenidades.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {viaje.amenidades.join(' · ')}
              </p>
            )}
          </div>

          <div className="flex items-center gap-4 border-y border-border py-3 md:border-y-0 md:border-x md:px-6 md:py-0">
            <div>
              <p className="tabular-nums text-xl font-semibold">
                {formatTimeShort(viaje.fechaHoraSalida)}
              </p>
              <p className="text-xs text-muted-foreground">{viaje.origen}</p>
            </div>

            <div className="flex flex-1 flex-col items-center gap-1 text-xs text-muted-foreground">
              <span className="tabular-nums inline-flex items-center gap-1">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {formatDuration(duracionMin)}
              </span>
              <span className="h-px w-full bg-border" />
            </div>

            <div className="text-right">
              <p className="tabular-nums text-xl font-semibold">
                {viaje.fechaHoraLlegadaEstimada
                  ? formatTimeShort(viaje.fechaHoraLlegadaEstimada)
                  : getArrivalTimeShort(viaje.fechaHoraSalida, duracionMin)}
              </p>
              <p className="text-xs text-muted-foreground">{viaje.destino}</p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 md:flex-col md:items-end">
            <div className="md:text-right">
              <p className="tabular-nums text-2xl font-bold">
                ${viaje.precio.toLocaleString('es-CO')}
              </p>
              <p className="tabular-nums text-xs text-muted-foreground">
                {pasajeros > 1
                  ? `Total (${pasajeros}): $${totalEstimado.toLocaleString('es-CO')}`
                  : 'Tarifa por pasajero'}
              </p>
            </div>

            <Link to={seatsUrl}>
              <Button className="border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]">
                <span>Seleccionar silla</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Link>
          </div>
        </BentoCard>
      </motion.div>
    </li>
  );
}

export function Buscar() {
  const [searchParams, setSearchParams] = useSearchParams();
  const forceIntro = searchParams.get('intro') === '1';
  const { data: ciudades = ciudadesMock } = useCiudades();
  const reduceMotion = Boolean(useReducedMotion());
  const shouldPlayInitially =
    !reduceMotion && (forceIntro || !hasSeenBuscarIntro());
  const [introRunId, setIntroRunId] = useState(() =>
    shouldPlayInitially ? 1 : 0,
  );
  const [rawPhase, setPhase] = useState<IntroPhase>(() =>
    shouldPlayInitially ? 'bus' : 'static',
  );
  const [busVisible, setBusVisible] = useState(() => shouldPlayInitially);
  const [prevForceIntro, setPrevForceIntro] = useState(forceIntro);
  if (forceIntro !== prevForceIntro) {
    setPrevForceIntro(forceIntro);
    if (forceIntro && !reduceMotion) {
      setIntroRunId((n) => n + 1);
      setPhase('bus');
      setBusVisible(true);
    }
  }
  const phase: IntroPhase = reduceMotion ? 'static' : rawPhase;
  const [titleOrigin, setTitleOrigin] = useState({ x: 0, y: 0 });
  const curtainMoverRef = useRef<HTMLDivElement | null>(null);
  const titleSlotRef = useRef<HTMLDivElement | null>(null);

  const skipIntro = () => {
    markBuscarIntroSeen();
    setBusVisible(false);
    setIntroRunId(0);
    setPhase('static');
  };

  useEffect(() => {
    if (introRunId === 0 || reduceMotion) return;
    const mover = curtainMoverRef.current;

    let busAnim: Animation | null = null;
    let busDone = false;

    const finishBus = () => {
      if (busDone) return;
      busDone = true;
      setBusVisible(false);
    };

    const titleTimer = window.setTimeout(() => {
      const rect = titleSlotRef.current?.getBoundingClientRect();
      if (rect && rect.width > 0) {
        setTitleOrigin({
          x: window.innerWidth / 2 - (rect.left + rect.width / 2),
          y: window.innerHeight / 2 - (rect.top + rect.height / 2),
        });
      }
      markBuscarIntroSeen();
      setPhase((p) => (p === 'bus' ? 'title' : p));
    }, TITLE_TRIGGER_MS);

    const contentTimer = window.setTimeout(() => {
      setPhase((p) => (p === 'bus' || p === 'title' ? 'blocks' : p));
    }, CONTENT_TRIGGER_MS);

    let fallbackTimer: number | null = null;
    if (mover) {
      busAnim = mover.animate(
        [
          { transform: 'translate3d(calc(-100% + 100vw), 0, 0)' },
          { transform: 'translate3d(100vw, 0, 0)' },
        ],
        {
          duration: BUS_DURATION_MS,
          easing: 'cubic-bezier(0.22, 0.78, 0.36, 1)',
          fill: 'forwards',
        },
      );
      busAnim.onfinish = finishBus;
      fallbackTimer = window.setTimeout(finishBus, BUS_DURATION_MS + 200);
    } else {
      finishBus();
    }

    return () => {
      busDone = true;
      window.clearTimeout(titleTimer);
      window.clearTimeout(contentTimer);
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
      }
      busAnim?.cancel();
    };
  }, [introRunId, reduceMotion]);

  const isStatic = phase === 'static';
  const showTitle = phase === 'title' || phase === 'blocks';
  const showBlocks = phase === 'blocks' || isStatic;
  const setBuscarIntroReady = useOnboardingStore((s) => s.setBuscarIntroReady);

  useEffect(() => {
    const ready = showBlocks && !busVisible;
    setBuscarIntroReady(ready);
    return () => {
      setBuscarIntroReady(false);
    };
  }, [busVisible, setBuscarIntroReady, showBlocks]);
  const blocksState = showBlocks ? 'shown' : 'hidden';
  const blocksInitial = isStatic ? false : 'hidden';
  const blockTransition = isStatic
    ? { duration: 0 }
    : { duration: 0.3, delay: 0, ease: EASE_OUT };
  const secondBlockTransition = isStatic
    ? { duration: 0 }
    : { duration: 0.3, delay: 0.05, ease: EASE_OUT };

  const hoyIso = getLocalDateIso(0);
  const mananaIso = getLocalDateIso(1);

  const hasSearchQuery =
    searchParams.has('origen') ||
    searchParams.has('destino') ||
    searchParams.has('fecha');
  const initialOrigen = hasSearchQuery
    ? (searchParams.get('origen') ?? '')
    : 'Bogotá';
  const initialDestino = hasSearchQuery
    ? (searchParams.get('destino') ?? '')
    : 'Medellín';
  const initialFecha = hasSearchQuery
    ? (searchParams.get('fecha') ?? '')
    : mananaIso;
  const initialPasajeros = Math.min(
    6,
    Math.max(1, Number(searchParams.get('pasajeros')) || 1),
  );
  const initialClase = (searchParams.get('clase') ?? 'Todas') as
    | 'Todas'
    | ClaseServicio;

  const [origen, setOrigen] = useState(initialOrigen);
  const [destino, setDestino] = useState(initialDestino);
  const [cityWarning, setCityWarning] = useState<string | null>(null);
  const [fecha, setFecha] = useState(initialFecha);
  const [pasajeros, setPasajeros] = useState(initialPasajeros);
  const [franja, setFranja] = useState<FranjaHoraria>('todos');
  const [clase, setClase] = useState<'Todas' | ClaseServicio>(
    CLASES.includes(initialClase) ? initialClase : 'Todas',
  );
  const [orden, setOrden] = useState<OrdenViaje>('salida-asc');

  const idOrigen = useMemo(() => {
    const q = normalizeText(origen);
    return q
      ? ciudades.find((c) => normalizeText(c.nombre) === q)?.idCiudad
      : undefined;
  }, [ciudades, origen]);

  const idDestino = useMemo(() => {
    const q = normalizeText(destino);
    return q
      ? ciudades.find((c) => normalizeText(c.nombre) === q)?.idCiudad
      : undefined;
  }, [ciudades, destino]);

  const searchReady = Boolean(idOrigen && idDestino && fecha.trim());

  const { data: viajes = [], isLoading, isError } = useBuscarViajes({
    idOrigen,
    idDestino,
    fecha: fecha.trim() || undefined,
  });

  const syncQuery = (next: {
    origen?: string;
    destino?: string;
    fecha?: string;
    pasajeros?: number;
    clase?: 'Todas' | ClaseServicio;
  }) => {
    const params = new URLSearchParams();
    const o = (next.origen ?? origen).trim();
    const d = (next.destino ?? destino).trim();
    const f = next.fecha ?? fecha;
    const p = next.pasajeros ?? pasajeros;
    const c = next.clase ?? clase;

    if (o) params.set('origen', o);
    if (d) params.set('destino', d);
    if (f) params.set('fecha', f);
    if (p > 1) params.set('pasajeros', String(p));
    if (c !== 'Todas') params.set('clase', c);
    setSearchParams(params, { replace: true });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    syncQuery({});
  };

  const handleSwap = () => {
    setOrigen(destino);
    setDestino(origen);
    syncQuery({ origen: destino, destino: origen });
  };

  const handleClearFilters = () => {
    setOrigen('');
    setDestino('');
    setFecha('');
    setPasajeros(1);
    setFranja('todos');
    setClase('Todas');
    setOrden('salida-asc');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const handleLoadDefaultRoute = () => {
    setOrigen('Bogotá');
    setDestino('Medellín');
    setFecha(mananaIso);
    setFranja('todos');
    setClase('Todas');
    setOrden('salida-asc');
    syncQuery({
      origen: 'Bogotá',
      destino: 'Medellín',
      fecha: mananaIso,
      clase: 'Todas',
    });
  };

  const viajesFiltrados = useMemo<Viaje[]>(() => {
    const qOrigen = normalizeText(origen);
    const qDestino = normalizeText(destino);

    const filtered = viajes.filter((viaje) => {
      if (qOrigen && !normalizeText(viaje.origen).includes(qOrigen)) {
        return false;
      }
      if (qDestino && !normalizeText(viaje.destino).includes(qDestino)) {
        return false;
      }
      if (fecha && toBogotaDateIso(viaje.fechaHoraSalida) !== fecha) {
        return false;
      }
      if (!matchesFranja(viaje.fechaHoraSalida, franja)) {
        return false;
      }
      if (clase !== 'Todas' && viaje.claseServicio !== clase) {
        return false;
      }
      if (
        viaje.cuposDisponibles !== undefined &&
        viaje.cuposDisponibles < pasajeros
      ) {
        return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (orden === 'precio-asc') return a.precio - b.precio;
      if (orden === 'precio-desc') return b.precio - a.precio;
      return (
        new Date(a.fechaHoraSalida).getTime() -
        new Date(b.fechaHoraSalida).getTime()
      );
    });
  }, [clase, destino, fecha, franja, orden, origen, pasajeros, viajes]);

  return (
    <div className="isolate space-y-6">
      {/* Capas fijas de la intro: `contents` evita el margen de space-y */}
      <div className="contents">
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10">
          <img
            src={getDioramaFrameUrl(TOTAL_DIORAMA_FRAMES)}
            alt=""
            className="h-full w-full object-cover opacity-10"
          />
        </div>

        {typeof document !== 'undefined' &&
          !reduceMotion &&
          busVisible &&
          createPortal(
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none fixed inset-0 z-[60] overflow-hidden"
              >
                <div
                  ref={curtainMoverRef}
                  style={{ transform: 'translate3d(calc(-100% + 100vw), 0, 0)' }}
                  className="flex h-full w-max items-end will-change-transform"
                >
                  {/* Franja degradada de disolución detrás del bus (transparente -> color de delante) */}
                  <div
                    className="h-full w-[30vw] shrink-0"
                    style={{
                      background:
                        'linear-gradient(to right, transparent 0%, var(--foreground) 100%)',
                    }}
                  />

                  {/* Bus gigante de perfil mirando a la derecha + bloque frontal opuesto al tema */}
                  <div className="flex h-full w-max shrink-0 items-end bg-[var(--foreground)]">
                    <svg
                      viewBox="0 0 1000 420"
                      preserveAspectRatio="xMidYMid meet"
                      className="-mb-[1.5vh] -ml-[3.5vh] h-[96vh] w-auto shrink-0"
                    >
                      {/* Carrocería larga con techo curvo, frente inclinado y parachoques */}
                      <path
                        d="M 44 362 Q 16 362 16 334 L 16 86 Q 16 28 84 24 Q 480 10 854 24 Q 910 26 920 82 L 940 228 L 948 310 Q 952 362 904 362 Z"
                        strokeWidth="16"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="fill-[var(--background)] stroke-[var(--background)]"
                      />
                      {/* Espejo lateral derecho */}
                      <path
                        d="M 914 78 L 962 78 Q 982 78 982 98 L 982 178"
                        fill="none"
                        strokeWidth="16"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="stroke-[var(--background)]"
                      />
                      {/* Hilera de ventanas laterales redondeadas y parabrisas inclinado */}
                      <g className="fill-[var(--foreground)]">
                        <rect x="68" y="68" width="146" height="162" rx="22" />
                        <rect x="238" y="68" width="146" height="162" rx="22" />
                        <rect x="408" y="68" width="146" height="162" rx="22" />
                        <rect x="578" y="68" width="146" height="162" rx="22" />
                        <path d="M 776 68 L 878 68 Q 896 68 900 86 L 916 210 Q 918 230 898 230 L 776 230 Q 754 230 754 208 L 754 90 Q 754 68 776 68 Z" />
                      </g>
                      {/* Rueda trasera y delantera: paso de rueda + neumático + aro interior */}
                      <g>
                        <circle
                          cx="235"
                          cy="358"
                          r="62"
                          className="fill-[var(--foreground)]"
                        />
                        <circle
                          cx="235"
                          cy="358"
                          r="52"
                          className="fill-[var(--background)]"
                        />
                        <circle
                          cx="235"
                          cy="358"
                          r="24"
                          className="fill-[var(--foreground)]"
                        />
                        <circle
                          cx="775"
                          cy="358"
                          r="62"
                          className="fill-[var(--foreground)]"
                        />
                        <circle
                          cx="775"
                          cy="358"
                          r="52"
                          className="fill-[var(--background)]"
                        />
                        <circle
                          cx="775"
                          cy="358"
                          r="24"
                          className="fill-[var(--foreground)]"
                        />
                      </g>
                    </svg>
                    <div className="h-full w-screen shrink-0" />
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={skipIntro}
                className="sr-only focus:not-sr-only focus:fixed focus:right-6 focus:bottom-6 focus:z-[70] cursor-pointer rounded-full border border-[var(--border)] bg-[var(--background)] px-4 py-2 text-xs font-medium text-[var(--foreground)] shadow-lg transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-[var(--muted)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Saltar intro
              </button>
            </>,
            document.body,
          )}
      </div>

      <div className="space-y-1">
        <div ref={titleSlotRef} className="w-fit max-w-full">
          <motion.h1
            initial={false}
            animate={
              phase === 'bus'
                ? { opacity: 0, x: 0, y: 0, scale: 1 }
                : showTitle
                  ? {
                    opacity: [0, 1, 1, 1],
                    x: [titleOrigin.x, titleOrigin.x, titleOrigin.x, 0],
                    y: [
                      titleOrigin.y + 32,
                      titleOrigin.y - 10,
                      titleOrigin.y,
                      0,
                    ],
                    scale: [0.86, 1.12, 1.06, 1],
                  }
                  : { opacity: 1, x: 0, y: 0, scale: 1 }
            }
            transition={
              showTitle
                ? {
                  duration: 0.54,
                  times: [0, 0.34, 0.5, 1],
                  ease: EASE_OUT,
                }
                : { duration: 0 }
            }
            className="font-display text-3xl font-bold tracking-tight"
          >
            Horarios y rutas disponibles
          </motion.h1>
        </div>

        <motion.p
          variants={{ hidden: { opacity: 0, y: 10 }, shown: { opacity: 1, y: 0 } }}
          initial={blocksInitial}
          animate={blocksState}
          transition={
            isStatic ? { duration: 0 } : { duration: 0.26, ease: EASE_OUT }
          }
          className="text-sm text-muted-foreground"
        >
          Compara horarios, clase de servicio y sillas disponibles antes de
          reservar.
        </motion.p>
      </div>

      {/* Barra Bento de búsqueda */}
      <motion.div
        variants={blockVariants}
        initial={blocksInitial}
        animate={blocksState}
        transition={blockTransition}
      >
        <BentoCard data-tour="buscar-form" className="p-5 sm:p-6">
          <datalist id="ciudades-buscar">
            {ciudades.map((ciudad) => (
              <option key={ciudad.idCiudad} value={ciudad.nombre} />
            ))}
          </datalist>

          <form
            onSubmit={handleSubmit}
            className="grid items-end gap-3 lg:grid-cols-[1fr_auto_1fr_1.15fr_auto_auto]"
          >
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                Origen
              </span>
              <input
                id="buscar-origen"
                name="origen"
                list="ciudades-buscar"
                type="text"
                value={origen}
                onChange={(e) => {
                  const res = sanitizeLetters(e.target.value);
                  setOrigen(res.value);
                  setCityWarning(res.warning);
                }}
                placeholder="Cualquier ciudad"
                className="h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>

            <button
              type="button"
              onClick={handleSwap}
              aria-label="Intercambiar origen y destino"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-border bg-background/60 text-foreground transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-muted active:scale-[0.97]"
            >
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            </button>

            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                Destino
              </span>
              <input
                id="buscar-destino"
                name="destino"
                list="ciudades-buscar"
                type="text"
                value={destino}
                onChange={(e) => {
                  const res = sanitizeLetters(e.target.value);
                  setDestino(res.value);
                  setCityWarning(res.warning);
                }}
                placeholder="Cualquier ciudad"
                className="h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                <span>Fecha</span>
                <span className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setFecha(hoyIso);
                      syncQuery({ fecha: hoyIso });
                    }}
                    className={cn(
                      'cursor-pointer rounded-full px-2 py-0.5 text-[11px]',
                      fecha === hoyIso
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-foreground/80',
                    )}
                  >
                    Hoy
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFecha(mananaIso);
                      syncQuery({ fecha: mananaIso });
                    }}
                    className={cn(
                      'cursor-pointer rounded-full px-2 py-0.5 text-[11px]',
                      fecha === mananaIso
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-foreground/80',
                    )}
                  >
                    Mañana
                  </button>
                </span>
              </div>
              <input
                type="date"
                aria-label="Fecha de salida"
                value={fecha}
                onChange={(e) => {
                  setFecha(e.target.value);
                  syncQuery({ fecha: e.target.value });
                }}
                className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            <div className="space-y-1">
              <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                Pasajeros
              </span>
              <div className="flex h-10 items-center justify-between gap-2 rounded-sm border border-border bg-background/60 px-2">
                <button
                  type="button"
                  aria-label="Reducir pasajeros"
                  onClick={() => {
                    const next = Math.max(1, pasajeros - 1);
                    setPasajeros(next);
                    syncQuery({ pasajeros: next });
                  }}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-sm font-semibold hover:bg-muted active:scale-[0.97]"
                >
                  −
                </button>
                <span className="tabular-nums min-w-[2ch] text-center text-sm font-semibold">
                  {pasajeros}
                </span>
                <button
                  type="button"
                  aria-label="Aumentar pasajeros"
                  onClick={() => {
                    const next = Math.min(6, pasajeros + 1);
                    setPasajeros(next);
                    syncQuery({ pasajeros: next });
                  }}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-sm font-semibold hover:bg-muted active:scale-[0.97]"
                >
                  +
                </button>
              </div>
            </div>

            <Button type="submit" className="h-10 px-5">
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>Filtrar</span>
            </Button>
          </form>
          {cityWarning && (
            <p
              role="alert"
              className="mt-2 text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {cityWarning}
            </p>
          )}
        </BentoCard>
      </motion.div>

      {/* Filtros por horario, clase y ordenamiento */}
      <motion.div
        variants={blockVariants}
        initial={blocksInitial}
        animate={blocksState}
        transition={secondBlockTransition}
      >
        <BentoCard
          data-tour="buscar-filtros"
          className="flex flex-wrap items-center justify-between gap-4 p-4 sm:px-6"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Filter className="h-3.5 w-3.5" aria-hidden="true" />
              Horario:
            </span>
            {FRANJAS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFranja(item.id)}
                className={cn(
                  'cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors duration-150',
                  franja === item.id
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted/70 text-foreground/85 hover:bg-muted',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {CLASES.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    setClase(item);
                    syncQuery({ clase: item });
                  }}
                  className={cn(
                    'cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors duration-150',
                    clase === item
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted/70 text-foreground/85 hover:bg-muted',
                  )}
                >
                  {item}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>Orden:</span>
              <select
                value={orden}
                onChange={(e) => setOrden(e.target.value as OrdenViaje)}
                className="h-8 rounded-full border border-border bg-background/70 px-3 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="salida-asc">Salida más próxima</option>
                <option value="precio-asc">Menor precio</option>
                <option value="precio-desc">Mayor precio</option>
              </select>
            </label>
          </div>
        </BentoCard>
      </motion.div>

      {/* Resultados: siempre en el DOM; en visitas repetidas arrancan visibles sin reanimar */}
      <motion.div
        variants={{ hidden: { opacity: 0, y: 12 }, shown: { opacity: 1, y: 0 } }}
        initial={blocksInitial}
        animate={blocksState}
        transition={
          isStatic
            ? { duration: 0 }
            : { duration: 0.24, delay: 0.09, ease: EASE_OUT }
        }
        className="flex items-center justify-between text-xs text-muted-foreground"
      >
        <span className="tabular-nums">
          {isLoading
            ? 'Consultando salidas...'
            : isError
              ? ''
              : `${viajesFiltrados.length} ${viajesFiltrados.length === 1
                ? 'salida encontrada'
                : 'salidas encontradas'
              }`}
        </span>
        {(origen || destino || fecha || franja !== 'todos' || clase !== 'Todas') && (
          <button
            type="button"
            onClick={handleClearFilters}
            className="cursor-pointer font-medium text-foreground underline-offset-4 hover:underline dark:text-secondary"
          >
            Limpiar filtros
          </button>
        )}
      </motion.div>

      {!searchReady && (
        <BentoCard
          data-tour="buscar-resultados"
          className="flex flex-col items-start justify-between gap-4 p-8 sm:flex-row sm:items-center"
        >
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold">
              Completa origen, destino y fecha
            </h2>
            <p className="text-sm text-muted-foreground">
              Selecciona una ciudad de origen, un destino y la fecha de viaje
              para consultar salidas disponibles.
            </p>
          </div>
          <Button variant="outline" onClick={handleLoadDefaultRoute}>
            Ver Bogotá -&gt; Medellín (mañana)
          </Button>
        </BentoCard>
      )}

      {searchReady && isLoading && (
        <BentoCard
          data-tour="buscar-resultados"
          className="p-8 text-sm text-muted-foreground"
        >
          Consultando salidas programadas...
        </BentoCard>
      )}

      {searchReady && isError && (
        <BentoCard
          data-tour="buscar-resultados"
          className="border-destructive/40 p-8 text-sm text-destructive"
        >
          No pudimos consultar los viajes disponibles. Intenta nuevamente.
        </BentoCard>
      )}

      {searchReady && !isLoading && !isError && viajesFiltrados.length === 0 && (
        <BentoCard
          data-tour="buscar-resultados"
          className="flex flex-col items-start justify-between gap-4 p-8 sm:flex-row sm:items-center"
        >
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold">
              Sin salidas con esos filtros
            </h2>
            <p className="text-sm text-muted-foreground">
              Prueba otra fecha, cambia la franja horaria o limpia los filtros
              para ajustar tu búsqueda.
            </p>
          </div>
          <Button variant="outline" onClick={handleLoadDefaultRoute}>
            Ver Bogotá -&gt; Medellín (mañana)
          </Button>
        </BentoCard>
      )}

      {searchReady && !isLoading && !isError && viajesFiltrados.length > 0 && (
        <ul
          data-tour="buscar-resultados"
          className="space-y-4 overflow-x-clip"
        >
          {viajesFiltrados.map((viaje, index) => (
            <ViajeCard
              key={viaje.idViaje}
              viaje={viaje}
              index={index}
              pasajeros={pasajeros}
              showBlocks={showBlocks}
              reduceMotion={reduceMotion}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
