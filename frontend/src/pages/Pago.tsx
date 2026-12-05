import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  CreditCard,
  Landmark,
  ShieldCheck,
  Smartphone,
  Wifi,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { ApiError, type MetodoPagoApi } from '@/api';
import { EmptyState } from '@/components/shared/EmptyState';
import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import { useProcesarPago } from '@/hooks/usePagos';
import { useCompra } from '@/hooks/useVentas';
import { useViaje } from '@/hooks/useViajes';
import { formatTimeShort } from '@/lib/date';
import {
  sanitizeCardExpiry,
  sanitizeCardNumber,
  sanitizeDigits,
  sanitizeLetters,
} from '@/lib/inputValidation';
import { cn } from '@/lib/utils';

type MetodoPago = 'tarjeta' | 'pse' | 'billetera';

const METODO_API_MAP: Record<MetodoPago, MetodoPagoApi> = {
  tarjeta: 'TARJETA_CREDITO',
  pse: 'PSE',
  billetera: 'BILLETERA_DIGITAL',
};

const METODOS: {
  id: MetodoPago;
  label: string;
  hint: string;
  icon: typeof CreditCard;
}[] = [
  {
    id: 'tarjeta',
    label: 'Tarjeta',
    hint: 'Crédito o débito',
    icon: CreditCard,
  },
  { id: 'pse', label: 'PSE', hint: 'Débito bancario', icon: Landmark },
  {
    id: 'billetera',
    label: 'Billetera',
    hint: 'Nequi / Daviplata',
    icon: Smartphone,
  },
];

const BANCOS_PSE = [
  'Bancolombia',
  'Davivienda',
  'Banco de Bogotá',
  'BBVA Colombia',
  'Banco de Occidente',
] as const;

const formatCop = (value: number) => `$${value.toLocaleString('es-CO')} COP`;

function formatHold(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getCardNetwork(digits: string): string {
  if (digits.startsWith('4')) return 'VISA';
  if (digits.startsWith('5') || digits.startsWith('2')) return 'MASTERCARD';
  if (digits.startsWith('3')) return 'AMEX';
  return 'VIAJANDO YA';
}

export function Pago() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const compraParam = searchParams.get('compra');
  const parsedCompra = compraParam ? Number(compraParam) : NaN;
  const idCompraNum =
    Number.isInteger(parsedCompra) && parsedCompra > 0 ? parsedCompra : null;
  const {
    data: compra,
    isLoading: loadingCompra,
    isError: errorCompra,
  } = useCompra(idCompraNum);

  const effectiveViajeId = compra?.idViaje ?? null;
  const {
    data: viaje,
    isLoading: loadingViaje,
    isError: errorViaje,
  } = useViaje(effectiveViajeId);
  const procesarPago = useProcesarPago();

  const sillas = useMemo(
    () => (compra ? compra.tiquetes.map((t) => String(t.numeroSilla)) : []),
    [compra],
  );

  const total = compra?.valorTotal ?? 0;
  const price =
    compra && sillas.length > 0
      ? Math.round(compra.valorTotal / sillas.length)
      : (viaje?.precio ?? 0);

  const [metodo, setMetodo] = useState<MetodoPago>('tarjeta');
  const [mobileStep, setMobileStep] = useState<1 | 2 | 3>(1);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [paymentError, setPaymentError] = useState<{
    title: string;
    detail: string;
  } | null>(null);

  // Estado del formulario según método
  const [cardNumber, setCardNumber] = useState('');
  const [cardName, setCardName] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [banco, setBanco] = useState<string>(BANCOS_PSE[0]);
  const [tipoPersona, setTipoPersona] = useState<'natural' | 'juridica'>(
    'natural',
  );
  const [pseDoc, setPseDoc] = useState('');
  const [billetera, setBilletera] = useState<'nequi' | 'daviplata'>('nequi');
  const [celular, setCelular] = useState('');
  const [warnings, setWarnings] = useState<Record<string, string | null>>({});

  const setFieldWarning = (key: string, warning: string | null) => {
    setWarnings((prev) =>
      prev[key] === warning ? prev : { ...prev, [key]: warning },
    );
  };

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const expMs = compra?.fechaHoraExpiracion
    ? new Date(compra.fechaHoraExpiracion).getTime()
    : 0;
  const secondsLeft =
    expMs > 0 && Number.isFinite(expMs)
      ? Math.max(0, Math.floor((expMs - nowMs) / 1000))
      : 0;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!compra || procesarPago.isPending || secondsLeft === 0) return;
    if (metodo === 'tarjeta' && warnings.cardExpiry) return;

    const isMobile =
      typeof window !== 'undefined' &&
      !window.matchMedia('(min-width: 1024px)').matches;
    if (isMobile && mobileStep < 3) {
      setMobileStep(3);
      return;
    }

    setPaymentError(null);
    try {
      const pago = await procesarPago.mutateAsync({
        idCompra: compra.idCompra,
        metodo: METODO_API_MAP[metodo],
      });

      if (pago.estado === 'APROBADO') {
        navigate('/confirmacion', { replace: true });
        return;
      }

      setPaymentError({
        title: 'Pago rechazado por la pasarela',
        detail:
          pago.motivoRechazo ||
          'La entidad rechazo la transaccion. Puedes cambiar de metodo o reintentar mientras tu reserva siga activa.',
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 503) {
        setPaymentError({
          title: 'Pasarela temporalmente no disponible',
          detail:
            'El servicio de pagos no respondio a tiempo (503). Tu reserva sigue activa; intenta nuevamente en unos segundos.',
        });
        return;
      }
      if (error instanceof ApiError) {
        setPaymentError({
          title: 'No pudimos completar el pago',
          detail: error.message,
        });
        return;
      }
      setPaymentError({
        title: 'Error de conexion',
        detail:
          'No pudimos comunicarnos con el servidor de pagos. Verifica tu conexion e intenta de nuevo.',
      });
    }
  };

  const metodoActual = METODOS.find((m) => m.id === metodo) ?? METODOS[0];

  const compraUrl = effectiveViajeId
    ? `/asientos?viaje=${effectiveViajeId}`
    : '/buscar';

  const holdCritical = secondsLeft <= 120;
  const maskedDigits = cardNumber.replace(/\D/g, '').slice(0, 16);
  const cardNetwork = getCardNetwork(maskedDigits);
  const cardPreview = maskedDigits
    ? maskedDigits.padEnd(16, '•').replace(/(.{4})/g, '$1 ').trim()
    : '•••• •••• •••• ••••';

  if (!idCompraNum) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          icon={CreditCard}
          title="No hay una reserva activa para pagar"
          description="Selecciona primero una salida, elige tus sillas y registra los pasajeros antes de iniciar el pago."
          action={{ label: 'Ver horarios disponibles', to: '/buscar' }}
        />
      </div>
    );
  }

  if (loadingCompra || loadingViaje) {
    return (
      <BentoCard className="p-8 text-sm text-muted-foreground">
        Preparando resumen de pago...
      </BentoCard>
    );
  }

  if (errorCompra || !compra) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          icon={AlertTriangle}
          tone="danger"
          eyebrow="Reserva no encontrada"
          title="No pudimos cargar tu reserva"
          description="Es posible que la reserva haya expirado o no pertenezca a tu sesion actual."
          action={{ label: 'Explorar horarios', to: '/buscar' }}
        />
      </div>
    );
  }

  if (compra?.estado === 'PAGADA') {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          icon={ShieldCheck}
          title="Esta compra ya fue pagada"
          description="Tus tiquetes ya estan emitidos y disponibles en Mis Tiquetes."
          action={{ label: 'Ir a Mis Tiquetes', to: '/confirmacion' }}
        />
      </div>
    );
  }

  if (
    compra &&
    (compra.estado === 'EXPIRADA' || compra.estado === 'CANCELADA')
  ) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          icon={Clock}
          tone="warning"
          title="Tu reserva ya no esta activa"
          description="El tiempo limite de reserva vencio o la compra fue cancelada. Selecciona nuevamente tus sillas."
          action={{ label: 'Explorar horarios', to: '/buscar' }}
        />
      </div>
    );
  }

  if (secondsLeft === 0) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          icon={Clock}
          tone="warning"
          eyebrow="Reserva expirada"
          title="El tiempo de reserva expiro"
          description="Las sillas apartadas se liberaron automaticamente. Selecciona nuevamente tu salida y tus sillas."
          action={{ label: 'Explorar horarios', to: '/buscar' }}
        />
      </div>
    );
  }

  if (errorViaje || !viaje) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          icon={AlertTriangle}
          tone="danger"
          eyebrow="Viaje no disponible"
          title="No pudimos validar la salida para el pago"
          description="Vuelve al catalogo para iniciar una nueva reserva."
          action={{ label: 'Explorar horarios', to: '/buscar' }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <Link
            to={compraUrl}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Volver a selección de asientos</span>
          </Link>
          <div className="space-y-1">
            <h1 className="font-display text-3xl font-bold tracking-tight">
              Pasarela de pago
            </h1>
            <p className="text-sm text-muted-foreground">
              Elige tu método preferido para confirmar la reserva y emitir los
              tiquetes.
            </p>
          </div>
        </div>

        {/* Temporizador de bloqueo de sillas */}
        <div
          data-tour="pago-temporizador"
          className={cn(
            'inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium',
            holdCritical
              ? 'border-destructive/45 bg-destructive/15 text-destructive'
              : 'border-border bg-card/80 text-foreground',
          )}
        >
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sillas reservadas por</span>
          <span className="tabular-nums font-semibold">
            {formatHold(secondsLeft)}
          </span>
        </div>
      </div>

      {/* Indicador compacto de paso */}
      <ol
        aria-label="Progreso de compra"
        className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
      >
        <li className="rounded-full bg-muted/70 px-3 py-1">1. Asientos</li>
        <li aria-hidden="true">→</li>
        <li className="rounded-full bg-muted/70 px-3 py-1">2. Pasajeros</li>
        <li aria-hidden="true">→</li>
        <li className="rounded-full bg-primary px-3 py-1 font-medium text-primary-foreground">
          3. Pago
        </li>
        <li aria-hidden="true">→</li>
        <li className="rounded-full bg-muted/40 px-3 py-1">4. Tiquetes</li>
      </ol>

      {paymentError && (
        <BentoCard
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 border-destructive/40 bg-destructive/10 px-5 py-4 text-sm text-destructive"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              <p className="font-semibold">{paymentError.title}</p>
              <p className="text-xs text-destructive/90">
                {paymentError.detail}
              </p>
            </div>
          </div>
          <Button
            type="submit"
            form="form-pago"
            size="sm"
            variant="outline"
            disabled={procesarPago.isPending || secondsLeft === 0}
            className="border-destructive/40 bg-card text-foreground hover:bg-muted"
          >
            Reintentar pago
          </Button>
        </BentoCard>
      )}

      {/* Pasos internos del pago solo en móvil */}
      <ol
        data-tour="pago-pasos-movil"
        aria-label="Pasos del pago móvil"
        className="grid grid-cols-3 gap-1.5 rounded-full bg-muted/65 p-1 text-center text-xs lg:hidden"
      >
        {(
          [
            { step: 1, label: '1. Método' },
            { step: 2, label: '2. Datos' },
            { step: 3, label: '3. Resumen' },
          ] as const
        ).map((item) => {
          const canJumpBack = item.step < mobileStep;
          const isCurrent = item.step === mobileStep;
          return (
            <li key={item.step}>
              <button
                type="button"
                disabled={!canJumpBack}
                onClick={() => canJumpBack && setMobileStep(item.step)}
                className={cn(
                  'w-full rounded-full py-1.5 font-medium transition-[background-color,color] duration-150 ease-[var(--ease-out)]',
                  isCurrent
                    ? 'bg-primary text-primary-foreground'
                    : canJumpBack
                      ? 'cursor-pointer text-foreground/85 hover:bg-muted'
                      : 'text-muted-foreground opacity-70',
                )}
              >
                {item.label}
              </button>
            </li>
          );
        })}
      </ol>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        <form
          id="form-pago"
          onSubmit={handleSubmit}
          className={cn('space-y-4', mobileStep === 3 && 'hidden lg:block')}
        >
          {/* Paso 1 móvil / siempre visible en escritorio: Selector de método */}
          <BentoCard
            data-tour="pago-metodos"
            className={cn(
              'space-y-4 p-5 sm:p-6',
              mobileStep !== 1 && 'hidden lg:block',
            )}
          >
            <h2 className="font-display text-lg font-semibold">
              Método de pago
            </h2>
            <div
              role="radiogroup"
              aria-label="Seleccionar método de pago"
              className="grid gap-3 sm:grid-cols-3"
            >
              {METODOS.map((item) => {
                const Icon = item.icon;
                const active = metodo === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setMetodo(item.id);
                      if (paymentError) setPaymentError(null);
                    }}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 rounded-md border p-3.5 text-left transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98]',
                      active
                        ? 'border-primary bg-primary/12 text-foreground ring-1 ring-primary/40'
                        : 'border-border bg-background/50 text-foreground/85 hover:bg-muted/70',
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
                        active
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted text-foreground/80',
                      )}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-sm font-semibold">
                        {item.label}
                      </span>
                      <span className="block text-[11px] text-muted-foreground">
                        {item.hint}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <Button
              type="button"
              size="lg"
              onClick={() => setMobileStep(2)}
              className="w-full border-transparent bg-[#9B7240] text-white hover:bg-[#856033] lg:hidden dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
            >
              <span>Continuar con {metodoActual.label}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </BentoCard>

          {/* Paso 2 móvil / siempre visible en escritorio: Detalles del método */}
          <BentoCard
            data-tour="pago-detalles"
            className={cn(
              'space-y-5 p-5 sm:p-6',
              mobileStep !== 2 && 'hidden lg:block',
            )}
          >
            {metodo === 'tarjeta' && (
              <>
                {/* Vista previa de tarjeta con proporción real ISO (1.586:1) */}
                <div className="relative mx-auto flex aspect-[1.586/1] w-full max-w-[360px] flex-col justify-between overflow-hidden rounded-[22px] border border-[#CAD2C5]/25 bg-gradient-to-br from-[#233037] via-[#354F52] to-[#52796F] p-5 text-[#CAD2C5] shadow-[0_20px_42px_-16px_rgba(15,23,28,0.55)] sm:p-6">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-12 -right-12 h-36 w-36 rounded-full bg-[#84A98C]/20 blur-2xl"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-14 -left-10 h-36 w-36 rounded-full bg-[#C5A880]/20 blur-2xl"
                  />

                  <div className="relative flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.16em] text-[#CAD2C5] uppercase">
                      <img
                        src="/logo-viajando-ya.png"
                        alt=""
                        aria-hidden="true"
                        className="h-4 w-4 object-contain brightness-0 invert"
                      />
                      <span>Viajando ya Pay</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <Wifi
                        className="h-4 w-4 rotate-90 text-[#CAD2C5]/75"
                        aria-hidden="true"
                      />
                      <span className="font-display text-xs font-bold tracking-[0.14em] text-[#E2CFAF]">
                        {cardNetwork}
                      </span>
                    </div>
                  </div>

                  <div className="relative space-y-3">
                    {/* Chip metálico EMV */}
                    <div
                      aria-hidden="true"
                      className="grid h-8 w-11 grid-cols-3 gap-px overflow-hidden rounded-[6px] border border-[#E2CFAF]/50 bg-gradient-to-br from-[#E2CFAF] via-[#C5A880] to-[#9B7240] p-1 opacity-90"
                    >
                      <span className="rounded-[2px] border border-[#2F3E46]/30" />
                      <span className="rounded-[2px] border border-[#2F3E46]/30" />
                      <span className="rounded-[2px] border border-[#2F3E46]/30" />
                    </div>

                    <p className="tabular-nums font-display text-base font-semibold tracking-[0.16em] text-white sm:text-lg">
                      {cardPreview}
                    </p>
                  </div>

                  <div className="relative flex items-end justify-between gap-4 text-xs">
                    <div className="min-w-0">
                      <span className="block text-[9px] tracking-[0.14em] uppercase opacity-70">
                        Titular
                      </span>
                      <span className="block truncate font-medium tracking-wide text-white uppercase">
                        {cardName.trim() || 'NOMBRE DEL TITULAR'}
                      </span>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="block text-[9px] tracking-[0.14em] uppercase opacity-70">
                        Vence
                      </span>
                      <span className="tabular-nums font-medium text-white">
                        {cardExpiry.trim() || 'MM/AA'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label
                    htmlFor="pago-tarjeta-numero"
                    className="block space-y-1 text-xs font-medium text-muted-foreground sm:col-span-2"
                  >
                    <span>Número de tarjeta</span>
                    <input
                      id="pago-tarjeta-numero"
                      name="cardNumber"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9 ]{15,19}"
                      required
                      maxLength={19}
                      aria-invalid={Boolean(warnings.cardNumber)}
                      value={cardNumber}
                      onChange={(e) => {
                        const res = sanitizeCardNumber(e.target.value);
                        setCardNumber(res.value);
                        setFieldWarning('cardNumber', res.warning);
                      }}
                      placeholder="4532 8900 1234 5678"
                      className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    {warnings.cardNumber && (
                      <p
                        role="alert"
                        className="pt-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                      >
                        {warnings.cardNumber}
                      </p>
                    )}
                  </label>

                  <label
                    htmlFor="pago-tarjeta-titular"
                    className="block space-y-1 text-xs font-medium text-muted-foreground sm:col-span-2"
                  >
                    <span>Nombre en la tarjeta</span>
                    <input
                      id="pago-tarjeta-titular"
                      name="cardName"
                      type="text"
                      required
                      aria-invalid={Boolean(warnings.cardName)}
                      value={cardName}
                      onChange={(e) => {
                        const res = sanitizeLetters(e.target.value);
                        setCardName(res.value);
                        setFieldWarning('cardName', res.warning);
                      }}
                      placeholder="Como aparece impreso"
                      className="h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    {warnings.cardName && (
                      <p
                        role="alert"
                        className="pt-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                      >
                        {warnings.cardName}
                      </p>
                    )}
                  </label>

                  <label
                    htmlFor="pago-tarjeta-exp"
                    className="block space-y-1 text-xs font-medium text-muted-foreground"
                  >
                    <span>Vencimiento (MM/AA)</span>
                    <input
                      id="pago-tarjeta-exp"
                      name="cardExpiry"
                      type="text"
                      inputMode="numeric"
                      pattern="(0[1-9]|1[0-2])/[0-9]{2}"
                      required
                      maxLength={5}
                      aria-invalid={Boolean(warnings.cardExpiry)}
                      value={cardExpiry}
                      onChange={(e) => {
                        const res = sanitizeCardExpiry(e.target.value);
                        setCardExpiry(res.value);
                        setFieldWarning('cardExpiry', res.warning);
                      }}
                      placeholder="09/28"
                      className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    {warnings.cardExpiry && (
                      <p
                        role="alert"
                        className="pt-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                      >
                        {warnings.cardExpiry}
                      </p>
                    )}
                  </label>

                  <label
                    htmlFor="pago-tarjeta-cvv"
                    className="block space-y-1 text-xs font-medium text-muted-foreground"
                  >
                    <span>Código de seguridad (CVV)</span>
                    <input
                      id="pago-tarjeta-cvv"
                      name="cardCvv"
                      type="password"
                      inputMode="numeric"
                      pattern="[0-9]{3,4}"
                      required
                      maxLength={4}
                      aria-invalid={Boolean(warnings.cardCvv)}
                      value={cardCvv}
                      onChange={(e) => {
                        const res = sanitizeDigits(e.target.value, 4);
                        setCardCvv(res.value);
                        setFieldWarning('cardCvv', res.warning);
                      }}
                      placeholder="•••"
                      className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    {warnings.cardCvv && (
                      <p
                        role="alert"
                        className="pt-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                      >
                        {warnings.cardCvv}
                      </p>
                    )}
                  </label>
                </div>
              </>
            )}

            {metodo === 'pse' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label
                  htmlFor="pago-pse-banco"
                  className="block space-y-1 text-xs font-medium text-muted-foreground sm:col-span-2"
                >
                  <span>Entidad bancaria</span>
                  <select
                    id="pago-pse-banco"
                    name="banco"
                    value={banco}
                    onChange={(e) => setBanco(e.target.value)}
                    className="h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {BANCOS_PSE.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>

                <label
                  htmlFor="pago-pse-persona"
                  className="block space-y-1 text-xs font-medium text-muted-foreground"
                >
                  <span>Tipo de persona</span>
                  <select
                    id="pago-pse-persona"
                    name="tipoPersona"
                    value={tipoPersona}
                    onChange={(e) =>
                      setTipoPersona(e.target.value as 'natural' | 'juridica')
                    }
                    className="h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="natural">Persona natural</option>
                    <option value="juridica">Persona jurídica</option>
                  </select>
                </label>

                <label
                  htmlFor="pago-pse-doc"
                  className="block space-y-1 text-xs font-medium text-muted-foreground"
                >
                  <span>CC / NIT del titular</span>
                  <input
                    id="pago-pse-doc"
                    name="pseDoc"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{5,12}"
                    maxLength={12}
                    required
                    aria-invalid={Boolean(warnings.pseDoc)}
                    value={pseDoc}
                    onChange={(e) => {
                      const res = sanitizeDigits(e.target.value, 12);
                      setPseDoc(res.value);
                      setFieldWarning('pseDoc', res.warning);
                    }}
                    placeholder="1098742310"
                    className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  {warnings.pseDoc && (
                    <p
                      role="alert"
                      className="pt-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                    >
                      {warnings.pseDoc}
                    </p>
                  )}
                </label>

                <p className="text-xs text-muted-foreground sm:col-span-2">
                  Al confirmar serás redirigido a tu portal bancario (flujo
                  simulado en demo).
                </p>
              </div>
            )}

            {metodo === 'billetera' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex items-center gap-2 sm:col-span-2">
                  {(['nequi', 'daviplata'] as const).map((wallet) => (
                    <button
                      key={wallet}
                      type="button"
                      onClick={() => setBilletera(wallet)}
                      className={cn(
                        'cursor-pointer rounded-full px-4 py-1.5 text-xs font-medium capitalize transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
                        billetera === wallet
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted/70 text-foreground/85 hover:bg-muted',
                      )}
                    >
                      {wallet}
                    </button>
                  ))}
                </div>

                <label
                  htmlFor="pago-billetera-celular"
                  className="block space-y-1 text-xs font-medium text-muted-foreground sm:col-span-2"
                >
                  <span>Número celular vinculado</span>
                  <input
                    id="pago-billetera-celular"
                    name="celular"
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]{10}"
                    maxLength={10}
                    required
                    aria-invalid={Boolean(warnings.celular)}
                    value={celular}
                    onChange={(e) => {
                      const res = sanitizeDigits(e.target.value, 10);
                      setCelular(res.value);
                      setFieldWarning('celular', res.warning);
                    }}
                    placeholder="3001234567"
                    className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  {warnings.celular && (
                    <p
                      role="alert"
                      className="pt-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                    >
                      {warnings.celular}
                    </p>
                  )}
                </label>
              </div>
            )}

            <div className="flex gap-2 pt-2 lg:hidden">
              <Button
                type="button"
                variant="outline"
                onClick={() => setMobileStep(1)}
                className="flex-1"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Método</span>
              </Button>
              <Button
                type="submit"
                className="flex-[1.5] border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
              >
                <span>Ver resumen</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </BentoCard>
        </form>

        {/* Paso 3 móvil / resumen lateral sticky en escritorio */}
        <div
          className={cn(
            'lg:sticky lg:top-24',
            mobileStep !== 3 && 'hidden lg:block',
          )}
        >
          <BentoCard className="space-y-5 p-6">
            <div className="space-y-1">
              <p className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                Resumen del pago
              </p>
              <p className="font-display text-lg font-semibold">
                {viaje.origen} → {viaje.destino}
              </p>
              <p className="tabular-nums text-xs text-muted-foreground">
                Salida {formatTimeShort(viaje.fechaHoraSalida)}
                {viaje.placaBus && ` · Bus ${viaje.placaBus}`}
              </p>
            </div>

            <dl className="space-y-1.5 border-t border-border pt-4 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <dt>Método</dt>
                <dd className="font-medium text-foreground">
                  {metodoActual.label}
                </dd>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <dt>Sillas ({sillas.length})</dt>
                <dd className="tabular-nums">{sillas.join(', ')}</dd>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <dt>Tarifa por silla</dt>
                <dd className="tabular-nums">{formatCop(price)}</dd>
              </div>
              <div className="flex items-baseline justify-between border-t border-border pt-3">
                <dt className="font-medium">Total a pagar</dt>
                <dd className="tabular-nums font-display text-2xl font-semibold">
                  {formatCop(total)}
                </dd>
              </div>
            </dl>

            <div className="flex items-center gap-2 rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              <ShieldCheck
                className="h-4 w-4 shrink-0 text-primary dark:text-secondary"
                aria-hidden="true"
              />
              <span>Transacción cifrada · Emisión instantánea de QR</span>
            </div>

            <div className="flex flex-col gap-2">
              <Button
                type="submit"
                form="form-pago"
                size="lg"
                disabled={secondsLeft === 0 || procesarPago.isPending}
                className="w-full border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
              >
                <span>
                  {procesarPago.isPending
                    ? 'Procesando pago...'
                    : `Pagar ${formatCop(total)}`}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setMobileStep(2)}
                className="w-full lg:hidden"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Editar datos de pago</span>
              </Button>
            </div>
          </BentoCard>
        </div>
      </div>
    </div>
  );
}
