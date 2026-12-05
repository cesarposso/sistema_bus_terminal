import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Mail,
  Phone,
  Ticket,
  User,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import {
  ApiError,
  type CompraRespuesta,
  type PasajeroDeTiquete,
} from '@/api';
import { EmptyState } from '@/components/shared/EmptyState';
import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import {
  useAsignarPasajeros,
  useCrearReserva,
  useMapaSillas,
} from '@/hooks/useVentas';
import { useViaje } from '@/hooks/useViajes';
import { formatTimeShort } from '@/lib/date';
import {
  EMAIL_DOMAIN_PATTERN,
  isValidEmail,
  sanitizeDigits,
  sanitizeEmail,
  sanitizeLetters,
  sanitizePassport,
  validateEmailOnBlur,
} from '@/lib/inputValidation';
import { parseSeatSelection } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';

const TIPOS_DOCUMENTO = ['CC', 'CE', 'TI', 'PASAPORTE', 'PPT'] as const;

type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

interface PasajeroForm {
  nombreCompleto: string;
  tipoDocumento: TipoDocumento;
  numeroDocumento: string;
}

const EMPTY_PASAJERO: PasajeroForm = {
  nombreCompleto: '',
  tipoDocumento: 'CC',
  numeroDocumento: '',
};

const formatCop = (value: number) => `$${value.toLocaleString('es-CO')} COP`;

function splitNombreCompleto(
  raw: string,
): { nombres: string; apellidos: string } | null {
  const parts = raw.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  if (parts.length < 2) return null;
  const apellidos = parts.slice(-1)[0];
  const nombres = parts.slice(0, -1).join(' ');
  if (nombres.length < 2 || apellidos.length < 2) return null;
  return { nombres, apellidos };
}

export function Compra() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);

  const idViaje = searchParams.get('viaje');
  const parsedId = idViaje ? Number(idViaje) : NaN;
  const idViajeNum =
    Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null;
  const { data: viaje, isLoading, isError } = useViaje(idViajeNum);
  const { data: sillasMapa = [], isLoading: loadingSillas } =
    useMapaSillas(idViajeNum);
  const crearReserva = useCrearReserva();
  const asignarPasajeros = useAsignarPasajeros();

  const rawSillas = searchParams.get('sillas') ?? '';

  const sillasParsed = useMemo(
    () => parseSeatSelection(rawSillas),
    [rawSillas],
  );
  const sillasSeleccionadas = sillasParsed ?? [];

  const price = viaje?.precio ?? 0;
  const total = sillasSeleccionadas.length * price;

  const arrival = viaje?.fechaHoraLlegadaEstimada
    ? formatTimeShort(viaje.fechaHoraLlegadaEstimada)
    : viaje?.duracionMin !== undefined
      ? formatTimeShort(
          new Date(
            new Date(viaje.fechaHoraSalida).getTime() +
              viaje.duracionMin * 60_000,
          ).toISOString(),
        )
      : null;

  const [pasajeros, setPasajeros] = useState<Record<string, PasajeroForm>>({});
  const [correo, setCorreo] = useState(() => user?.correo ?? '');
  const [telefono, setTelefono] = useState(() => user?.telefono ?? '');
  const [warnings, setWarnings] = useState<Record<string, string | null>>({});
  const [reservaActiva, setReservaActiva] = useState<CompraRespuesta | null>(
    null,
  );
  const [submitError, setSubmitError] = useState<{
    message: string;
    isConflict: boolean;
  } | null>(null);

  useEffect(() => {
    if (!submitError?.isConflict || !idViajeNum) return;
    const timer = window.setTimeout(() => {
      navigate(`/asientos?viaje=${idViajeNum}`, {
        replace: true,
        state: { conflictMessage: submitError.message },
      });
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [idViajeNum, navigate, submitError]);

  const setFieldWarning = (key: string, warning: string | null) => {
    setWarnings((prev) =>
      prev[key] === warning ? prev : { ...prev, [key]: warning },
    );
  };

  const handleNombreChange = (silla: string, raw: string) => {
    const res = sanitizeLetters(raw);
    setFieldWarning(`nombre-${silla}`, res.warning);
    setPasajeros((prev) => ({
      ...prev,
      [silla]: {
        ...(prev[silla] ?? EMPTY_PASAJERO),
        nombreCompleto: res.value,
      },
    }));
  };

  const handleTipoDocChange = (silla: string, nextTipo: TipoDocumento) => {
    const current = pasajeros[silla] ?? EMPTY_PASAJERO;
    const res =
      nextTipo === 'PASAPORTE'
        ? sanitizePassport(current.numeroDocumento)
        : sanitizeDigits(current.numeroDocumento, 12);
    setFieldWarning(`doc-${silla}`, res.warning);
    setPasajeros((prev) => ({
      ...prev,
      [silla]: {
        ...current,
        tipoDocumento: nextTipo,
        numeroDocumento: res.value,
      },
    }));
  };

  const handleDocChange = (silla: string, raw: string) => {
    const current = pasajeros[silla] ?? EMPTY_PASAJERO;
    const res =
      current.tipoDocumento === 'PASAPORTE'
        ? sanitizePassport(raw)
        : sanitizeDigits(raw, 12);
    setFieldWarning(`doc-${silla}`, res.warning);
    setPasajeros((prev) => ({
      ...prev,
      [silla]: {
        ...current,
        numeroDocumento: res.value,
      },
    }));
  };

  const isSubmitting = crearReserva.isPending || asignarPasajeros.isPending;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!idViajeNum || isSubmitting) return;

    if (!isValidEmail(correo)) {
      setFieldWarning(
        'correo',
        'Ingresa un correo completo con dominio (ej. nombre@gmail.com).',
      );
      return;
    }

    const pasajerosValidados: Record<
      string,
      {
        tipoDocumento: TipoDocumento;
        numeroDocumento: string;
        nombres: string;
        apellidos: string;
      }
    > = {};

    for (const silla of sillasSeleccionadas) {
      const formPasajero = pasajeros[silla] ?? EMPTY_PASAJERO;
      const nombreSplit = splitNombreCompleto(formPasajero.nombreCompleto);
      if (!nombreSplit) {
        setSubmitError({
          message: `Ingresa nombre y apellido completos para el pasajero de la silla ${silla}.`,
          isConflict: false,
        });
        return;
      }
      const docClean = formPasajero.numeroDocumento.replace(/[^A-Za-z0-9]/g, '');
      if (docClean.length < 5) {
        setSubmitError({
          message: `Ingresa un documento valido (minimo 5 caracteres) para la silla ${silla}.`,
          isConflict: false,
        });
        return;
      }
      pasajerosValidados[silla] = {
        tipoDocumento: formPasajero.tipoDocumento,
        numeroDocumento: docClean,
        nombres: nombreSplit.nombres,
        apellidos: nombreSplit.apellidos,
      };
    }

    setSubmitError(null);

    try {
      let compra = reservaActiva;
      if (!compra) {
        const idsSilla: number[] = [];
        for (const silla of sillasSeleccionadas) {
          const numero = Number(silla);
          const sillaReal = sillasMapa.find((s) => s.numero === numero);
          if (!sillaReal || sillaReal.estado !== 'DISPONIBLE') {
            setSubmitError({
              message: `La silla ${silla} ya no esta disponible. Te redirigimos al mapa para elegir nuevamente.`,
              isConflict: true,
            });
            return;
          }
          idsSilla.push(sillaReal.idSilla);
        }
        compra = await crearReserva.mutateAsync({
          idViaje: idViajeNum,
          idsSilla,
        });
        setReservaActiva(compra);
      }

      const pasajerosPayload: PasajeroDeTiquete[] = compra.tiquetes.map(
        (tiquete) => {
          const info = pasajerosValidados[String(tiquete.numeroSilla)];
          if (!info) {
            throw new Error(
              `No encontramos los datos del pasajero para la silla ${tiquete.numeroSilla}.`,
            );
          }
          return {
            idTiquete: tiquete.idTiquete,
            tipoDocumento: info.tipoDocumento,
            numeroDocumento: info.numeroDocumento,
            nombres: info.nombres,
            apellidos: info.apellidos,
          };
        },
      );

      await asignarPasajeros.mutateAsync({
        idCompra: compra.idCompra,
        body: { pasajeros: pasajerosPayload },
      });

      navigate(`/pago?compra=${compra.idCompra}`);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setSubmitError({
          message:
            error.message ||
            'Una o mas sillas fueron apartadas por otro comprador. Te redirigimos al mapa para elegir nuevamente.',
          isConflict: true,
        });
        return;
      }
      setSubmitError({
        message:
          error instanceof Error
            ? error.message
            : 'No pudimos registrar la reserva. Intenta nuevamente.',
        isConflict: false,
      });
    }
  };

  const asientosUrl = idViajeNum ? `/asientos?viaje=${idViajeNum}` : '/buscar';

  if (!idViajeNum || !sillasParsed) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          icon={Ticket}
          title="Seleccion de viaje incompleta"
          description="Debes elegir una salida disponible y entre 1 y 5 sillas antes de ingresar los datos de pasajeros."
          action={{ label: 'Explorar horarios', to: '/buscar' }}
          secondaryAction={
            idViajeNum
              ? { label: 'Elegir sillas', to: `/asientos?viaje=${idViajeNum}` }
              : undefined
          }
        />
      </div>
    );
  }

  if (isLoading || loadingSillas) {
    return (
      <BentoCard className="p-8 text-sm text-muted-foreground">
        Cargando detalles del viaje...
      </BentoCard>
    );
  }

  if (isError || !viaje) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          icon={AlertTriangle}
          tone="danger"
          eyebrow="Viaje no disponible"
          title="No pudimos validar la salida seleccionada"
          description="Regresa al catalogo para elegir un viaje activo disponible."
          action={{ label: 'Ver horarios disponibles', to: '/buscar' }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link
          to={asientosUrl}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Volver a selección de asientos</span>
        </Link>
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-bold tracking-tight">
            Datos de compra
          </h1>
          <p className="text-sm text-muted-foreground">
            Ingresa los datos de cada pasajero para asignar sus sillas y emitir
            los tiquetes.
          </p>
        </div>
      </div>

      {submitError && (
        <BentoCard
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 border-[#C5A880]/45 bg-[#C5A880]/15 px-5 py-4 text-sm text-[#856033] dark:text-[#C5A880]"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{submitError.message}</span>
          </div>
          {submitError.isConflict && (
            <Link
              to={asientosUrl}
              className="text-xs font-semibold underline underline-offset-4"
            >
              Volver a elegir sillas
            </Link>
          )}
        </BentoCard>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        {/* Formularios de pasajeros y contacto */}
        <form id="form-compra" onSubmit={handleSubmit} className="space-y-4">
          {sillasSeleccionadas.map((silla, index) => {
            const datos = pasajeros[silla] ?? EMPTY_PASAJERO;
            const nombreWarn = warnings[`nombre-${silla}`];
            const docWarn = warnings[`doc-${silla}`];
            const esPasaporte = datos.tipoDocumento === 'PASAPORTE';

            return (
              <BentoCard
                key={silla}
                data-tour={index === 0 ? 'compra-pasajeros' : undefined}
                className="space-y-4 p-5 sm:p-6"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="inline-flex items-center gap-2 font-display text-lg font-semibold">
                    <User
                      className="h-4 w-4 text-primary dark:text-secondary"
                      aria-hidden="true"
                    />
                    <span>Pasajero {index + 1}</span>
                  </h2>
                  <span className="tabular-nums rounded-full bg-primary/15 px-3 py-0.5 text-xs font-medium text-primary dark:text-secondary">
                    Asiento {silla}
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-[1.4fr_0.7fr_1fr]">
                  <label
                    htmlFor={`pasajero-nombre-${silla}`}
                    className="block space-y-1 text-xs font-medium text-muted-foreground"
                  >
                    <span>Nombre completo</span>
                    <input
                      id={`pasajero-nombre-${silla}`}
                      name={`pasajero-nombre-${silla}`}
                      type="text"
                      required
                      aria-invalid={Boolean(nombreWarn)}
                      value={datos.nombreCompleto}
                      onChange={(e) =>
                        handleNombreChange(silla, e.target.value)
                      }
                      placeholder="Nombre y apellidos"
                      className="h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    {nombreWarn && (
                      <p
                        role="alert"
                        className="pt-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                      >
                        {nombreWarn}
                      </p>
                    )}
                  </label>

                  <label
                    htmlFor={`pasajero-tipo-${silla}`}
                    className="block space-y-1 text-xs font-medium text-muted-foreground"
                  >
                    <span>Documento</span>
                    <select
                      id={`pasajero-tipo-${silla}`}
                      name={`pasajero-tipo-${silla}`}
                      value={datos.tipoDocumento}
                      onChange={(e) =>
                        handleTipoDocChange(
                          silla,
                          e.target.value as TipoDocumento,
                        )
                      }
                      className="h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {TIPOS_DOCUMENTO.map((tipo) => (
                        <option key={tipo} value={tipo}>
                          {tipo}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label
                    htmlFor={`pasajero-doc-${silla}`}
                    className="block space-y-1 text-xs font-medium text-muted-foreground"
                  >
                    <span>Número</span>
                    <input
                      id={`pasajero-doc-${silla}`}
                      name={`pasajero-doc-${silla}`}
                      type="text"
                      inputMode={esPasaporte ? 'text' : 'numeric'}
                      pattern={esPasaporte ? '[A-Za-z0-9-]{5,15}' : '[0-9]{5,12}'}
                      maxLength={esPasaporte ? 15 : 12}
                      required
                      aria-invalid={Boolean(docWarn)}
                      value={datos.numeroDocumento}
                      onChange={(e) => handleDocChange(silla, e.target.value)}
                      placeholder={esPasaporte ? 'AB123456' : '1098742310'}
                      className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    {docWarn && (
                      <p
                        role="alert"
                        className="pt-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                      >
                        {docWarn}
                      </p>
                    )}
                  </label>
                </div>
              </BentoCard>
            );
          })}

          <BentoCard
            data-tour="compra-contacto"
            className="space-y-4 p-5 sm:p-6"
          >
            <div className="space-y-0.5">
              <h2 className="font-display text-lg font-semibold">
                Datos de contacto
              </h2>
              <p className="text-xs text-muted-foreground">
                Enviaremos tus tiquetes y el código QR a estos datos.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label
                htmlFor="compra-correo"
                className="block space-y-1 text-xs font-medium text-muted-foreground"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  Correo electrónico
                </span>
                <input
                  id="compra-correo"
                  name="correo"
                  type="email"
                  pattern={EMAIL_DOMAIN_PATTERN}
                  title="Ingresa un correo completo con dominio (ej. nombre@gmail.com)"
                  required
                  aria-invalid={Boolean(warnings.correo)}
                  value={correo}
                  onChange={(e) => {
                    const res = sanitizeEmail(e.target.value);
                    setCorreo(res.value);
                    setFieldWarning('correo', res.warning);
                  }}
                  onBlur={(e) =>
                    setFieldWarning(
                      'correo',
                      validateEmailOnBlur(e.currentTarget.value),
                    )
                  }
                  placeholder="pasajero@correo.com"
                  className="h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                {warnings.correo && (
                  <p
                    role="alert"
                    className="pt-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                  >
                    {warnings.correo}
                  </p>
                )}
              </label>

              <label
                htmlFor="compra-telefono"
                className="block space-y-1 text-xs font-medium text-muted-foreground"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  Teléfono celular
                </span>
                <input
                  id="compra-telefono"
                  name="telefono"
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]{7,10}"
                  maxLength={10}
                  required
                  aria-invalid={Boolean(warnings.telefono)}
                  value={telefono}
                  onChange={(e) => {
                    const res = sanitizeDigits(e.target.value, 10);
                    setTelefono(res.value);
                    setFieldWarning('telefono', res.warning);
                  }}
                  placeholder="3001234567"
                  className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                {warnings.telefono && (
                  <p
                    role="alert"
                    className="pt-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                  >
                    {warnings.telefono}
                  </p>
                )}
              </label>
            </div>
          </BentoCard>
        </form>

        {/* Resumen lateral sticky */}
        <div className="lg:sticky lg:top-24">
          <BentoCard data-tour="compra-resumen" className="space-y-5 p-6">
            <div className="space-y-1">
              <p className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                Resumen de compra
              </p>
              <p className="tabular-nums font-display text-lg font-semibold">
                {formatTimeShort(viaje.fechaHoraSalida)}
                {arrival && ` → ${arrival}`}
              </p>
              <p className="text-sm text-muted-foreground">
                {viaje.origen} → {viaje.destino}
                {viaje.placaBus && ` · Bus ${viaje.placaBus}`}
              </p>
            </div>

            <div className="space-y-2 border-t border-border pt-4">
              <p className="tabular-nums text-sm font-medium">
                {sillasSeleccionadas.length}{' '}
                {sillasSeleccionadas.length === 1
                  ? 'silla seleccionada'
                  : 'sillas seleccionadas'}
              </p>
              <ul className="flex flex-wrap gap-2">
                {sillasSeleccionadas.map((seat) => (
                  <li
                    key={seat}
                    className="tabular-nums rounded-full bg-primary/15 px-3 py-1 text-xs font-medium"
                  >
                    Asiento {seat}
                  </li>
                ))}
              </ul>
            </div>

            <dl className="space-y-1.5 border-t border-border pt-4 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <dt>Precio por silla</dt>
                <dd className="tabular-nums">{formatCop(price)}</dd>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <dt>Cantidad</dt>
                <dd className="tabular-nums">{sillasSeleccionadas.length}</dd>
              </div>
              <div className="flex items-baseline justify-between border-t border-border pt-3">
                <dt className="font-medium">Total a pagar</dt>
                <dd className="tabular-nums font-display text-2xl font-semibold">
                  {formatCop(total)}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col gap-2">
              <Button
                type="submit"
                form="form-compra"
                size="lg"
                disabled={isSubmitting || Boolean(submitError?.isConflict)}
                className="w-full border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
              >
                <span>
                  {isSubmitting ? 'Reservando sillas...' : 'Continuar al pago'}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Link to={asientosUrl} className="w-full">
                <Button variant="outline" className="w-full">
                  Cambiar sillas
                </Button>
              </Link>
            </div>
          </BentoCard>
        </div>
      </div>
    </div>
  );
}
