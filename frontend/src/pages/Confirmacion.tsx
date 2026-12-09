import { useEffect, useMemo, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Clock,
  Printer,
  Search,
  Ticket,
  X,
} from 'lucide-react';
import {
  AnimatePresence,
  motion,
  useReducedMotion,
} from 'motion/react';
import QRCode from 'qrcode';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';

import {
  type CancelacionRespuesta,
  type CompraRespuesta,
  viajesApi,
} from '@/api';
import { EmptyState } from '@/components/shared/EmptyState';
import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import {
  useCancelarTiquete,
  useMisCompras,
  useSimulacionCancelacion,
} from '@/hooks/useVentas';
import {
  computeDurationMinutes,
  formatDuration,
  formatTimeShort,
} from '@/lib/date';
import { printTicketPdf } from '@/lib/printTicket';
import { cn } from '@/lib/utils';
import type { Viaje } from '@/types';

const EASE_OUT = [0.22, 1, 0.36, 1] as const;
const STAGGER_STEP_S = 0.04;
const MAX_STAGGER_INDEX = 5;

function TicketQrSvg({ code }: { code: string }) {
  const qr = useMemo(() => {
    const matrix = QRCode.create(code || 'VIAJANDO-YA', {
      errorCorrectionLevel: 'M',
    });
    const { size, data } = matrix.modules;
    let d = '';
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (data[y * size + x]) {
          d += `M${x},${y}h1v1h-1z`;
        }
      }
    }
    return { size, d };
  }, [code]);

  return (
    <div className="rounded-sm bg-white p-3 ring-1 ring-border">
      <svg
        viewBox={`0 0 ${qr.size} ${qr.size}`}
        className="h-32 w-32 text-[#1F2B30]"
        shapeRendering="crispEdges"
        role="img"
        aria-label={`Código QR ${code}`}
      >
        <path d={qr.d} fill="currentColor" />
      </svg>
    </div>
  );
}

type EstadoTiquete = 'ACTIVO' | 'ABORDADO' | 'CANCELADO';
type FiltroEstado = 'TODOS' | EstadoTiquete;

interface TiqueteVista {
  idTiquete: number;
  idCompra: number;
  idSillaViaje: number;
  idPasajero: number;
  codigoQr: string;
  estado: EstadoTiquete;
  estadoCompra: CompraRespuesta['estado'];
  cancelacion: CancelacionRespuesta | null;
  origen: string;
  destino: string;
  fechaSalida: string;
  duracionMin: number;
  silla: string;
  placaBus: string;
  pasajero: string;
  documento: string;
  anden: string;
  precio: number;
}

const FILTROS_ESTADO: { id: FiltroEstado; label: string }[] = [
  { id: 'TODOS', label: 'Todos' },
  { id: 'ACTIVO', label: 'Activos' },
  { id: 'ABORDADO', label: 'Abordados' },
  { id: 'CANCELADO', label: 'Cancelados' },
];

const ESTADO_STYLE: Record<
  EstadoTiquete,
  { label: string; badge: string; dot: string }
> = {
  ACTIVO: {
    label: 'Activo',
    badge:
      'border-primary/25 bg-primary/10 text-primary dark:border-secondary/30 dark:bg-secondary/12 dark:text-secondary',
    dot: 'bg-primary dark:bg-secondary',
  },
  ABORDADO: {
    label: 'Abordado',
    badge: 'border-border bg-muted text-foreground/85',
    dot: 'bg-muted-foreground',
  },
  CANCELADO: {
    label: 'Cancelado',
    badge: 'border-destructive/25 bg-destructive/10 text-destructive',
    dot: 'bg-destructive',
  },
};

function getBadgeVisual(tiquete: TiqueteVista) {
  if (tiquete.estadoCompra === 'PENDIENTE_PAGO') {
    return {
      label: 'Pendiente de pago',
      badge: 'border-warning/30 bg-warning/10 text-warning',
      dot: 'bg-warning',
    };
  }
  if (tiquete.estadoCompra === 'EXPIRADA') {
    return {
      label: 'Expirada',
      badge: 'border-border bg-muted/60 text-muted-foreground',
      dot: 'bg-muted-foreground',
    };
  }
  return ESTADO_STYLE[tiquete.estado];
}

function getArrivalTimeShort(isoDate: string, durationMin: number): string {
  const start = new Date(isoDate).getTime();
  if (Number.isNaN(start) || durationMin <= 0) return '--:--';
  return formatTimeShort(new Date(start + durationMin * 60_000).toISOString());
}

function formatDateShort(isoDate: string): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatCop(value: number): string {
  return `$${value.toLocaleString('es-CO')}`;
}

function calcularReembolsoEstimado(
  fechaSalida: string,
  valor: number,
  ahoraMs: number,
) {
  const salidaMs = new Date(fechaSalida).getTime();
  const rawHoras = Number.isFinite(salidaMs)
    ? (salidaMs - ahoraMs) / 3_600_000
    : 0;
  if (rawHoras <= 0) {
    return {
      horasAnticipacion: 0,
      porcentajeReembolso: 0,
      valorReembolso: 0,
      puedeCancelarse: false,
      motivo: 'El viaje ya salió: ya no se puede cancelar el tiquete.' as
        | string
        | null,
    };
  }
  const porcentajeReembolso =
    rawHoras > 24 ? 90 : rawHoras >= 2 ? 50 : 0;
  return {
    horasAnticipacion: Math.round(rawHoras * 10) / 10,
    porcentajeReembolso,
    valorReembolso: Math.round((valor * porcentajeReembolso) / 100),
    puedeCancelarse: true,
    motivo: null as string | null,
  };
}

const REGLAS_REEMBOLSO = [
  { porcentaje: 90, etiqueta: 'Más de 24 horas antes de la salida' },
  { porcentaje: 50, etiqueta: 'Entre 24 y 2 horas antes de la salida' },
  {
    porcentaje: 0,
    etiqueta: 'Menos de 2 horas antes (sin reembolso, libera la silla)',
  },
] as const;

function formatearEstadoReembolso(cancelacion: CancelacionRespuesta): string {
  if (cancelacion.valorReembolso <= 0) {
    return 'Sin reembolso';
  }
  switch (cancelacion.estadoReembolso) {
    case 'PROCESADO':
      return 'Procesado';
    case 'PENDIENTE':
      return 'En verificación';
    case 'FALLIDO':
      return 'Fallido (requiere soporte)';
    default:
      return 'Pendiente de gestión';
  }
}

function CancelacionModal({
  tiquete,
  reduceMotion,
  onClose,
  onSuccess,
}: {
  tiquete: TiqueteVista;
  reduceMotion: boolean;
  onClose: () => void;
  onSuccess: (respuesta: CancelacionRespuesta, tiquete: TiqueteVista) => void;
}) {
  const [ahoraMs] = useState(() => Date.now());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const { data: simulacion, isLoading: loadingSimulacion } =
    useSimulacionCancelacion(tiquete.idTiquete);
  const cancelarMutation = useCancelarTiquete();

  const estimado = useMemo(
    () =>
      calcularReembolsoEstimado(tiquete.fechaSalida, tiquete.precio, ahoraMs),
    [ahoraMs, tiquete.fechaSalida, tiquete.precio],
  );
  const calculo = simulacion ?? estimado;
  const puedeConfirmar =
    calculo.puedeCancelarse && !cancelarMutation.isPending && !loadingSimulacion;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !cancelarMutation.isPending) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cancelarMutation.isPending, onClose]);

  const handleConfirm = async () => {
    if (!puedeConfirmar) return;
    setErrorMsg(null);
    try {
      const res = await cancelarMutation.mutateAsync(tiquete.idTiquete);
      onSuccess(res, tiquete);
    } catch (error) {
      setErrorMsg(
        error instanceof Error
          ? error.message
          : 'No pudimos cancelar el tiquete. Intenta nuevamente.',
      );
    }
  };

  return (
    <motion.div
      key="cancelacion-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Confirmar cancelación de tiquete"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.18, ease: EASE_OUT }}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: 12, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.97 }}
        transition={{ duration: reduceMotion ? 0 : 0.2, ease: EASE_OUT }}
        className="w-full max-w-md"
      >
        <BentoCard className="space-y-5 p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-medium text-warning">
                Política de cancelación
              </p>
              <h2 className="font-display text-xl font-medium tracking-tight">
                Cancelar pasaje · Silla {tiquete.silla}
              </h2>
              <p className="text-xs text-muted-foreground">
                {tiquete.origen} a {tiquete.destino} · {tiquete.pasajero}
              </p>
            </div>
            <button
              type="button"
              aria-label="Cerrar ventana"
              disabled={cancelarMutation.isPending}
              onClick={onClose}
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-sm border border-border text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
            >
              <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-2 rounded-md border border-border bg-background/50 p-4 text-sm">
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>Anticipación estimada</span>
              <span className="tabular-nums font-medium text-foreground">
                {loadingSimulacion
                  ? 'Calculando...'
                  : `${calculo.horasAnticipacion.toFixed(1)} horas`}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>Porcentaje aplicable</span>
              <span className="tabular-nums font-medium text-foreground">
                {calculo.porcentajeReembolso}%
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2 border-t border-border pt-2.5">
              <span className="font-medium">Reembolso esperado</span>
              <span className="tabular-nums font-display text-xl font-medium text-primary dark:text-secondary">
                {formatCop(calculo.valorReembolso)}
              </span>
            </div>
          </div>

          <ul className="space-y-1.5 text-xs">
            {REGLAS_REEMBOLSO.map((regla) => {
              const activa = calculo.porcentajeReembolso === regla.porcentaje;
              return (
                <li
                  key={regla.porcentaje}
                  className={cn(
                    'flex items-center justify-between rounded-sm border px-3 py-2',
                    activa
                      ? 'border-primary/35 bg-primary/8 font-medium text-foreground dark:border-secondary/40 dark:bg-secondary/10'
                      : 'border-border/60 text-muted-foreground',
                  )}
                >
                  <span>{regla.etiqueta}</span>
                  <span className="tabular-nums font-medium">
                    {regla.porcentaje}%
                  </span>
                </li>
              );
            })}
          </ul>

          {calculo.puedeCancelarse && calculo.porcentajeReembolso === 0 && (
            <p
              role="status"
              className="rounded-sm border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning"
            >
              Al faltar menos de 2 horas para la salida, la cancelación tiene 0%
              de reembolso: la silla quedará libre sin devolución de dinero.
            </p>
          )}

          {!calculo.puedeCancelarse && (
            <p
              role="alert"
              className="rounded-sm border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {calculo.motivo || 'Este tiquete ya no puede ser cancelado.'}
            </p>
          )}

          {errorMsg && (
            <p
              role="alert"
              className="rounded-sm border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {errorMsg}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              disabled={cancelarMutation.isPending}
              onClick={onClose}
            >
              Mantener tiquete
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!puedeConfirmar}
              onClick={() => void handleConfirm()}
            >
              {cancelarMutation.isPending
                ? 'Cancelando...'
                : 'Confirmar cancelación'}
            </Button>
          </div>
        </BentoCard>
      </motion.div>
    </motion.div>
  );
}

function PaseAbordajeCard({
  tiquete,
  onClose,
  onRequestCancel,
}: {
  tiquete: TiqueteVista;
  onClose?: () => void;
  onRequestCancel?: (tiquete: TiqueteVista) => void;
}) {
  const estadoStyle = getBadgeVisual(tiquete);

  return (
    <BentoCard className="space-y-5 p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <p className="text-xs font-medium text-muted-foreground">
              Pase de abordaje
            </p>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs font-medium',
                estadoStyle.badge,
              )}
            >
              <span
                className={cn('h-1.5 w-1.5 rounded-full', estadoStyle.dot)}
                aria-hidden="true"
              />
              {estadoStyle.label}
            </span>
          </div>
          <h2 className="font-display text-lg font-medium">
            {tiquete.origen} → {tiquete.destino}
          </h2>
        </div>

        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle del tiquete"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-sm border border-border bg-background/70 text-muted-foreground transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-muted hover:text-foreground active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        ) : (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-muted text-muted-foreground">
            <Ticket className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </span>
        )}
      </div>

      {/* Código QR escaneable */}
      <div className="flex flex-col items-center justify-center gap-2.5 rounded-md border border-border bg-background/50 p-5 text-center">
        <TicketQrSvg code={tiquete.codigoQr} />
        <p className="tabular-nums font-display text-sm font-medium tracking-wide">
          {tiquete.codigoQr}
        </p>
        <p className="text-xs text-muted-foreground">
          {tiquete.anden.toLowerCase().startsWith('por confirmar')
            ? 'Presenta este código al abordar (andén por confirmar en terminal)'
            : `Presenta este código al abordar en ${tiquete.anden}`}
        </p>
      </div>

      <dl className="space-y-2.5 border-t border-border pt-4 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Pasajero</dt>
          <dd className="text-right font-medium">{tiquete.pasajero}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Documento</dt>
          <dd className="tabular-nums text-right">{tiquete.documento}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Salida</dt>
          <dd className="tabular-nums text-right">
            {formatDateShort(tiquete.fechaSalida)} ·{' '}
            {formatTimeShort(tiquete.fechaSalida)}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Bus y silla</dt>
          <dd className="tabular-nums text-right">
            {tiquete.placaBus} · Silla {tiquete.silla}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t border-border pt-3">
          <dt className="font-medium">
            {tiquete.estadoCompra === 'PENDIENTE_PAGO'
              ? 'Total a pagar'
              : tiquete.estadoCompra === 'EXPIRADA'
                ? 'Total de reserva'
                : 'Total pagado'}
          </dt>
          <dd className="tabular-nums font-display text-xl font-medium">
            {formatCop(tiquete.precio)}
          </dd>
        </div>
        {tiquete.estado === 'CANCELADO' && tiquete.cancelacion && (
          <>
            <div className="flex items-center justify-between gap-4 border-t border-border/60 pt-2.5 text-xs">
              <dt className="text-muted-foreground">Reembolso</dt>
              <dd className="tabular-nums font-medium text-foreground">
                {tiquete.cancelacion.porcentajeReembolso}% ·{' '}
                {formatCop(tiquete.cancelacion.valorReembolso)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 text-xs">
              <dt className="text-muted-foreground">Estado del reembolso</dt>
              <dd className="font-medium text-foreground">
                {formatearEstadoReembolso(tiquete.cancelacion)}
              </dd>
            </div>
          </>
        )}
      </dl>

      <div className="flex flex-col gap-2 pt-1">
        {tiquete.estado === 'ACTIVO' &&
          tiquete.estadoCompra === 'PENDIENTE_PAGO' && (
            <Link to={`/pago?compra=${tiquete.idCompra}`} className="w-full">
              <Button className="w-full border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]">
                <span>Completar pago</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </Button>
            </Link>
          )}
        {tiquete.estadoCompra === 'PAGADA' && (
          <Button
            type="button"
            className="w-full border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
            onClick={() => printTicketPdf(tiquete)}
          >
            <Printer className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>Descargar / Imprimir PDF</span>
          </Button>
        )}
        {tiquete.estado === 'ACTIVO' &&
          tiquete.estadoCompra === 'PAGADA' &&
          onRequestCancel && (
            <Button
              type="button"
              variant="outline"
              onClick={() => onRequestCancel(tiquete)}
              className="w-full border-destructive/35 text-destructive hover:bg-destructive/10"
            >
              <Ban className="h-4 w-4" aria-hidden="true" />
              <span>Cancelar tiquete</span>
            </Button>
          )}
        <Link to="/buscar" onClick={onClose} className="w-full">
          <Button variant="outline" className="w-full">
            <span>Comprar otro viaje</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </Link>
      </div>
    </BentoCard>
  );
}

function TiqueteCardItem({
  tiquete,
  index,
  isSelected,
  reduceMotion,
  onSelect,
}: {
  tiquete: TiqueteVista;
  index: number;
  isSelected: boolean;
  reduceMotion: boolean;
  onSelect: (idTiquete: number) => void;
}) {
  const estadoStyle = getBadgeVisual(tiquete);

  return (
    <li>
      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: 8 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={
          reduceMotion
            ? { duration: 0 }
            : {
                duration: 0.24,
                delay: Math.min(index, MAX_STAGGER_INDEX) * STAGGER_STEP_S,
                ease: EASE_OUT,
              }
        }
      >
        <button
          type="button"
          aria-pressed={isSelected}
          onClick={() => onSelect(tiquete.idTiquete)}
          className="block w-full cursor-pointer touch-manipulation select-none rounded-lg text-left transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <BentoCard
            className={cn(
              'interactive-hover grid items-center gap-5 p-6 sm:grid-cols-[1.15fr_1fr_auto]',
              isSelected && 'lg:border-primary lg:ring-1 lg:ring-primary/35',
            )}
          >
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs font-medium',
                    estadoStyle.badge,
                  )}
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      estadoStyle.dot,
                    )}
                    aria-hidden="true"
                  />
                  {estadoStyle.label}
                </span>
                <span className="tabular-nums text-xs text-muted-foreground">
                  Silla {tiquete.silla}
                </span>
              </div>

              <h2 className="font-display text-xl font-medium">
                {tiquete.origen} → {tiquete.destino}
              </h2>

              <p className="tabular-nums text-xs text-muted-foreground">
                {formatDateShort(tiquete.fechaSalida)} · Código{' '}
                {tiquete.codigoQr}
              </p>
            </div>

            <div className="flex items-center gap-4 border-y border-border py-3 sm:border-y-0 sm:border-x sm:px-5 sm:py-0">
              <div>
                <p className="tabular-nums text-lg font-medium">
                  {formatTimeShort(tiquete.fechaSalida)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {tiquete.origen}
                </p>
              </div>

              <div className="flex flex-1 flex-col items-center gap-1 text-xs text-muted-foreground">
                <span className="tabular-nums inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  {formatDuration(tiquete.duracionMin)}
                </span>
                <span className="h-px w-full bg-border" />
              </div>

              <div className="text-right">
                <p className="tabular-nums text-lg font-medium">
                  {getArrivalTimeShort(
                    tiquete.fechaSalida,
                    tiquete.duracionMin,
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {tiquete.destino}
                </p>
              </div>
            </div>

            <div className="flex items-baseline justify-between gap-2 sm:flex-col sm:items-end sm:text-right">
              <p className="tabular-nums font-display text-xl font-medium">
                {formatCop(tiquete.precio)}
              </p>
              <p className="text-xs text-muted-foreground">
                <span className="lg:hidden">Toca para ver</span>
                <span className="hidden lg:inline">
                  {isSelected ? 'En pantalla' : 'Ver pase'}
                </span>
              </p>
            </div>
          </BentoCard>
        </button>
      </motion.div>
    </li>
  );
}

export function Confirmacion() {
  const reduceMotion = Boolean(useReducedMotion());
  const { data: compras = [], isLoading, isError, refetch } = useMisCompras();
  const [query, setQuery] = useState('');
  const [estado, setEstado] = useState<FiltroEstado>('TODOS');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<TiqueteVista | null>(null);
  const [cancelFeedback, setCancelFeedback] = useState<string | null>(null);

  const uniqueViajeIds = useMemo(() => {
    const ids = new Set<number>();
    for (const compra of compras) {
      if (compra.idViaje !== null && compra.idViaje > 0) {
        ids.add(compra.idViaje);
      }
    }
    return Array.from(ids);
  }, [compras]);

  const viajeQueries = useQueries({
    queries: uniqueViajeIds.map((idViaje) => ({
      queryKey: ['viajes', 'detalle', idViaje],
      queryFn: () => viajesApi.obtener(idViaje),
      retry: false,
    })),
  });

  const viajesById = useMemo(() => {
    const map = new Map<number, Viaje>();
    uniqueViajeIds.forEach((idViaje, idx) => {
      const data = viajeQueries[idx]?.data;
      if (data) map.set(idViaje, data);
    });
    return map;
  }, [uniqueViajeIds, viajeQueries]);

  const tiquetesReales = useMemo<TiqueteVista[]>(() => {
    const list: TiqueteVista[] = [];
    for (const compra of compras) {
      const viaje =
        compra.idViaje !== null ? viajesById.get(compra.idViaje) : undefined;
      const fechaSalida = viaje?.fechaHoraSalida ?? compra.fechaHoraCreacion;
      const duracionMin =
        viaje?.duracionMin ??
        (viaje
          ? (computeDurationMinutes(
              viaje.fechaHoraSalida,
              viaje.fechaHoraLlegadaEstimada,
            ) ?? 0)
          : 0);

      for (const t of compra.tiquetes) {
        const estadoVista: EstadoTiquete =
          t.estado === 'USADO'
            ? 'ABORDADO'
            : t.estado === 'CANCELADO'
              ? 'CANCELADO'
              : 'ACTIVO';
        const nombrePasajero = t.pasajero
          ? `${t.pasajero.nombres} ${t.pasajero.apellidos}`.trim()
          : 'Pasajero sin asignar';
        const documento = t.pasajero
          ? `${t.pasajero.tipoDocumento} ${t.pasajero.numeroDocumento}`
          : 'Sin documento';

        list.push({
          idTiquete: t.idTiquete,
          idCompra: compra.idCompra,
          idSillaViaje: t.numeroSilla,
          idPasajero: t.pasajero?.idPasajero ?? 0,
          codigoQr: t.codigo ?? `RES-${compra.idCompra}-${t.idTiquete}`,
          estado: estadoVista,
          estadoCompra: compra.estado,
          cancelacion: t.cancelacion ?? null,
          origen:
            viaje?.origen ??
            (compra.idViaje ? `Viaje #${compra.idViaje}` : 'Ruta programada'),
          destino: viaje?.destino ?? 'Destino confirmado',
          fechaSalida,
          duracionMin,
          silla: String(t.numeroSilla),
          placaBus: viaje?.placaBus ?? 'Por asignar',
          pasajero: nombrePasajero,
          documento,
          anden: 'Por confirmar en terminal',
          precio: t.valor,
        });
      }
    }
    return list;
  }, [compras, viajesById]);

  const closeDetail = () => {
    setMobileOpen(false);
    setSelectedId(null);
  };

  useEffect(() => {
    if (cancelTarget !== null || (selectedId === null && !mobileOpen)) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        setSelectedId(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cancelTarget, mobileOpen, selectedId]);

  useEffect(() => {
    if (!mobileOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    const handleDesktopChange = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileOpen(false);
    };

    mediaQuery.addEventListener('change', handleDesktopChange);
    return () => {
      document.body.style.overflow = prevOverflow;
      mediaQuery.removeEventListener('change', handleDesktopChange);
    };
  }, [mobileOpen]);

  const handleSelectTicket = (idTiquete: number) => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(min-width: 1024px)').matches
    ) {
      setSelectedId((prev) => (prev === idTiquete ? null : idTiquete));
      return;
    }
    setSelectedId(idTiquete);
    setMobileOpen(true);
  };

  const tiquetesFiltrados = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tiquetesReales.filter((tiquete) => {
      if (estado !== 'TODOS' && tiquete.estado !== estado) return false;
      if (!q) return true;
      return (
        tiquete.codigoQr.toLowerCase().includes(q) ||
        tiquete.origen.toLowerCase().includes(q) ||
        tiquete.destino.toLowerCase().includes(q) ||
        tiquete.pasajero.toLowerCase().includes(q)
      );
    });
  }, [estado, query, tiquetesReales]);

  const tiqueteActivo =
    selectedId === null
      ? null
      : (tiquetesFiltrados.find((t) => t.idTiquete === selectedId) ?? null);

  const handleClearFilters = () => {
    setQuery('');
    setEstado('TODOS');
  };

  const handleRequestCancel = (tiquete: TiqueteVista) => {
    setMobileOpen(false);
    setCancelTarget(tiquete);
  };

  const handleCancelSuccess = (
    respuesta: CancelacionRespuesta,
    tiquete: TiqueteVista,
  ) => {
    setCancelTarget(null);
    setCancelFeedback(
      respuesta.valorReembolso > 0
        ? `Tiquete silla ${tiquete.silla} cancelado. Reembolso calculado: ${respuesta.porcentajeReembolso}% (${formatCop(respuesta.valorReembolso)}).`
        : `Tiquete silla ${tiquete.silla} cancelado sin reembolso (0%). La silla fue liberada.`,
    );
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-medium tracking-tight sm:text-3xl">
          Mis tiquetes
        </h1>
        <p className="text-sm text-muted-foreground">
          Consulta tus pasajes emitidos, código QR de embarque y detalles de
          cada salida.
        </p>
      </div>

      {cancelFeedback && (
        <BentoCard
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 border-primary/25 bg-primary/8 px-5 py-3.5 text-sm text-foreground dark:border-secondary/30 dark:bg-secondary/10"
        >
          <span>{cancelFeedback}</span>
          <button
            type="button"
            onClick={() => setCancelFeedback(null)}
            aria-label="Cerrar aviso"
            className="cursor-pointer rounded-sm p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </BentoCard>
      )}

      {isLoading ? (
        <BentoCard className="p-8 text-sm text-muted-foreground">
          Consultando tus compras y tiquetes emitidos...
        </BentoCard>
      ) : isError ? (
        <EmptyState
          icon={AlertTriangle}
          tone="danger"
          eyebrow="Error de consulta"
          title="No pudimos cargar tus tiquetes"
          description="Ocurrió un problema al consultar tu historial de compras. Intenta nuevamente."
          action={{ label: 'Reintentar', onClick: () => void refetch() }}
          secondaryAction={{ label: 'Explorar horarios', to: '/buscar' }}
        />
      ) : tiquetesReales.length === 0 ? (
        <EmptyState
          icon={Ticket}
          title="Aún no tienes tiquetes emitidos"
          description="Cuando compres un pasaje aparecerá aquí con su código QR y los detalles de tu salida."
          action={{ label: 'Explorar horarios', to: '/buscar' }}
        />
      ) : (
        <>
          {/* Barra Bento de búsqueda y filtros */}
          <BentoCard
            data-tour="tiquetes-filtros"
            className="flex flex-wrap items-center justify-between gap-4 p-4 sm:px-6"
          >
            <label
              htmlFor="buscar-tiquete"
              className="relative flex min-w-[220px] flex-1 items-center sm:max-w-xs"
            >
              <Search
                className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                id="buscar-tiquete"
                name="buscar-tiquete"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar por código, ruta o pasajero"
                className="h-10 w-full rounded-sm border border-border bg-background/60 pr-3 pl-9 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>

            <div
              role="group"
              aria-label="Filtrar tiquetes por estado"
              className="flex flex-wrap items-center gap-1.5"
            >
              {FILTROS_ESTADO.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setEstado(item.id)}
                  className={cn(
                    'cursor-pointer touch-manipulation rounded-sm px-3 py-1.5 text-xs font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
                    estado === item.id
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted/70 text-foreground/85 hover:bg-muted',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </BentoCard>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="tabular-nums">
              {tiquetesFiltrados.length}{' '}
              {tiquetesFiltrados.length === 1
                ? 'tiquete encontrado'
                : 'tiquetes encontrados'}
            </span>
            {(query || estado !== 'TODOS') && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="cursor-pointer font-medium text-foreground underline-offset-4 hover:underline dark:text-secondary"
              >
                Limpiar filtros
              </button>
            )}
          </div>

          {tiquetesFiltrados.length === 0 ? (
            <EmptyState
              icon={Search}
              title="Sin tiquetes con esos filtros"
              description="Prueba otro código o limpia los filtros para ver todos tus pasajes."
              action={{ label: 'Mostrar todos', onClick: handleClearFilters }}
              secondaryAction={{ label: 'Buscar rutas', to: '/buscar' }}
            />
          ) : (
            <div
              className={cn(
                'grid lg:items-start',
                tiqueteActivo
                  ? 'lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-6'
                  : 'lg:grid-cols-[minmax(0,1fr)_0px] lg:gap-0',
              )}
            >
              {/* Lista de tiquetes */}
              <ul
                data-tour="tiquetes-lista"
                className="min-w-0 space-y-4 overflow-x-clip"
              >
                {tiquetesFiltrados.map((tiquete, index) => (
                  <TiqueteCardItem
                    key={tiquete.idTiquete}
                    tiquete={tiquete}
                    index={index}
                    isSelected={tiqueteActivo?.idTiquete === tiquete.idTiquete}
                    reduceMotion={reduceMotion}
                    onSelect={handleSelectTicket}
                  />
                ))}
              </ul>

              {/* Panel lateral solo en escritorio; en móvil se abre al tocar el tiquete */}
              <div
                aria-hidden={!tiqueteActivo}
                className={cn(
                  'hidden min-w-0 overflow-x-clip lg:sticky lg:top-24 lg:block',
                  !tiqueteActivo && 'pointer-events-none',
                )}
              >
                <div className="w-[380px]">
                  <AnimatePresence mode="wait">
                    {tiqueteActivo && (
                      <motion.div
                        key={tiqueteActivo.idTiquete}
                        data-tour="tiquetes-detalle"
                        initial={
                          reduceMotion
                            ? { opacity: 0 }
                            : { opacity: 0, x: 24, scale: 0.97 }
                        }
                        animate={{ opacity: 1, x: 0, scale: 1 }}
                        exit={
                          reduceMotion
                            ? { opacity: 0 }
                            : { opacity: 0, x: 20, scale: 0.97 }
                        }
                        transition={{
                          duration: reduceMotion ? 0.12 : 0.22,
                          ease: EASE_OUT,
                        }}
                      >
                        <PaseAbordajeCard
                          tiquete={tiqueteActivo}
                          onClose={() => setSelectedId(null)}
                          onRequestCancel={handleRequestCancel}
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {mobileOpen && tiqueteActivo && (
              <motion.div
                key="mobile-ticket-dialog"
                role="dialog"
                aria-modal="true"
                aria-label={`Pase de abordaje ${tiqueteActivo.codigoQr}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.18, ease: EASE_OUT }}
                onClick={closeDetail}
                className="fixed inset-0 z-[60] flex items-end justify-center bg-black/55 p-3 backdrop-blur-sm sm:items-center sm:p-6 lg:hidden"
              >
                <motion.div
                  data-tour="tiquetes-detalle"
                  initial={
                    reduceMotion ? false : { opacity: 0, y: 18, scale: 0.96 }
                  }
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={
                    reduceMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.96 }
                  }
                  transition={{ duration: reduceMotion ? 0 : 0.22, ease: EASE_OUT }}
                  onClick={(event) => event.stopPropagation()}
                  className="max-h-[88svh] w-full max-w-md overflow-y-auto rounded-lg"
                >
                  <PaseAbordajeCard
                    tiquete={tiqueteActivo}
                    onClose={closeDetail}
                    onRequestCancel={handleRequestCancel}
                  />
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {cancelTarget && (
              <CancelacionModal
                tiquete={cancelTarget}
                reduceMotion={reduceMotion}
                onClose={() => setCancelTarget(null)}
                onSuccess={handleCancelSuccess}
              />
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}
