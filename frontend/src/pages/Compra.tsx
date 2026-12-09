import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Mail,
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
import { SelectPopover } from '@/components/ui/popover-dropdown';
import {
  useAsignarPasajeros,
  useCrearReserva,
  useMapaSillas,
} from '@/hooks/useVentas';
import { useViaje } from '@/hooks/useViajes';
import { formatTimeShort } from '@/lib/date';
import {
  sanitizeDigits,
  sanitizeLetters,
  sanitizePassport,
} from '@/lib/inputValidation';
import { parseSeatSelection } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';

const TIPOS_DOCUMENTO = ['CC', 'CE', 'TI', 'PASAPORTE', 'PPT'] as const;

type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

const TIPOS_DOCUMENTO_OPTIONS = TIPOS_DOCUMENTO.map((tipo) => ({
  value: tipo,
  label: tipo,
}));

const esDocAlfanumerico = (tipo: TipoDocumento) =>
  tipo === 'PASAPORTE' || tipo === 'PPT';

interface PasajeroForm {
  nombres: string;
  apellidos: string;
  tipoDocumento: TipoDocumento;
  numeroDocumento: string;
}

const EMPTY_PASAJERO: PasajeroForm = {
  nombres: '',
  apellidos: '',
  tipoDocumento: 'CC',
  numeroDocumento: '',
};

const formatCop = (value: number) => `$${value.toLocaleString('es-CO')}`;

export function Compra() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);

  const idViaje = searchParams.get('viaje');
  const parsedId = idViaje ? Number(idViaje) : NaN;
  const idViajeNum =
    Number.isInteger(parsedId) && parsedId > 0 ? parsedId : null;
  const { data: viaje, isLoading, isError } = useViaje(idViajeNum);
  const {
    data: sillasMapa = [],
    isLoading: loadingSillas,
    isError: errorSillas,
    error: sillasErr,
    refetch: refetchSillas,
  } = useMapaSillas(idViajeNum);
  const crearReserva = useCrearReserva();
  const asignarPasajeros = useAsignarPasajeros();

  const rawSillas = searchParams.get('sillas') ?? '';

  const maxSeatNumber = useMemo(() => {
    if (sillasMapa.length > 0) {
      return sillasMapa.reduce((max, s) => Math.max(max, s.numero), 0);
    }
    if (viaje?.capacidadTotal && viaje.capacidadTotal > 0) {
      return viaje.capacidadTotal;
    }
    return 60;
  }, [sillasMapa, viaje?.capacidadTotal]);

  const sillasParsed = useMemo(
    () => parseSeatSelection(rawSillas, 5, maxSeatNumber),
    [maxSeatNumber, rawSillas],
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

  const handleNombresChange = (silla: string, raw: string) => {
    const res = sanitizeLetters(raw);
    setFieldWarning(`nombres-${silla}`, res.warning);
    setPasajeros((prev) => ({
      ...prev,
      [silla]: {
        ...(prev[silla] ?? EMPTY_PASAJERO),
        nombres: res.value,
      },
    }));
  };

  const handleApellidosChange = (silla: string, raw: string) => {
    const res = sanitizeLetters(raw);
    setFieldWarning(`apellidos-${silla}`, res.warning);
    setPasajeros((prev) => ({
      ...prev,
      [silla]: {
        ...(prev[silla] ?? EMPTY_PASAJERO),
        apellidos: res.value,
      },
    }));
  };

  const handleTipoDocChange = (silla: string, nextTipo: TipoDocumento) => {
    const current = pasajeros[silla] ?? EMPTY_PASAJERO;
    const res = esDocAlfanumerico(nextTipo)
      ? sanitizePassport(current.numeroDocumento, 20)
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
    const res = esDocAlfanumerico(current.tipoDocumento)
      ? sanitizePassport(raw, 20)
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

    const pasajerosValidados: Record<
      string,
      {
        tipoDocumento: TipoDocumento;
        numeroDocumento: string;
        nombres: string;
        apellidos: string;
      }
    > = {};

    const docsVistos = new Set<string>();
    for (const silla of sillasSeleccionadas) {
      const formPasajero = pasajeros[silla] ?? EMPTY_PASAJERO;
      const nombres = formPasajero.nombres.trim().replace(/\s+/g, ' ');
      const apellidos = formPasajero.apellidos.trim().replace(/\s+/g, ' ');
      if (nombres.length < 2 || apellidos.length < 2) {
        setSubmitError({
          message: `Ingresa nombres y apellidos (mínimo 2 caracteres cada uno) para el pasajero de la silla ${silla}.`,
          isConflict: false,
        });
        return;
      }
      const docClean = formPasajero.numeroDocumento.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if (docClean.length < 5) {
        setSubmitError({
          message: `Ingresa un documento válido (mínimo 5 caracteres) para la silla ${silla}.`,
          isConflict: false,
        });
        return;
      }
      const docKey = `${formPasajero.tipoDocumento}:${docClean}`;
      if (docsVistos.has(docKey)) {
        setSubmitError({
          message: `No puedes repetir el mismo documento (${formPasajero.tipoDocumento} ${docClean}) en dos sillas de la misma compra.`,
          isConflict: false,
        });
        return;
      }
      docsVistos.add(docKey);
      pasajerosValidados[silla] = {
        tipoDocumento: formPasajero.tipoDocumento,
        numeroDocumento: docClean,
        nombres,
        apellidos,
      };
    }

    setSubmitError(null);
    let fase: 'reserva' | 'pasajeros' = 'reserva';

    try {
      let compra = reservaActiva;
      if (!compra) {
        const idsSilla: number[] = [];
        for (const silla of sillasSeleccionadas) {
          const numero = Number(silla);
          const sillaReal = sillasMapa.find((s) => s.numero === numero);
          if (!sillaReal || sillaReal.estado !== 'DISPONIBLE') {
            setSubmitError({
              message: `La silla ${silla} ya no está disponible. Te redirigimos al mapa para elegir nuevamente.`,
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

      fase = 'pasajeros';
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
        const expiroOCerro =
          fase === 'pasajeros' &&
          /venci|expir|cerr|estado|pagad|cancel/i.test(error.message);
        if (expiroOCerro) {
          setReservaActiva(null);
        }
        setSubmitError({
          message:
            error.message ||
            (fase === 'reserva'
              ? 'Una o más sillas fueron apartadas por otro comprador. Te redirigimos al mapa para elegir nuevamente.'
              : 'Revisa los datos de los pasajeros registrados antes de continuar al pago.'),
          isConflict: fase === 'reserva' || expiroOCerro,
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
          title="Selección de viaje incompleta"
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

  if (isError || !viaje || errorSillas || sillasMapa.length === 0) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          icon={AlertTriangle}
          tone="danger"
          eyebrow="Viaje no disponible"
          title="No pudimos validar la salida seleccionada"
          description={
            errorSillas && sillasErr instanceof Error
              ? sillasErr.message
              : 'Regresa al catálogo para elegir un viaje activo disponible.'
          }
          action={{ label: 'Ver horarios disponibles', to: '/buscar' }}
          secondaryAction={
            errorSillas
              ? { label: 'Reintentar', onClick: () => void refetchSillas() }
              : undefined
          }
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
          <h1 className="font-display text-2xl font-medium tracking-tight sm:text-3xl">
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
          className="flex flex-wrap items-center justify-between gap-3 border-warning/35 bg-warning/10 px-5 py-4 text-sm text-warning"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <span>{submitError.message}</span>
          </div>
          {submitError.isConflict && (
            <Link
              to={asientosUrl}
              className="text-xs font-medium underline underline-offset-4"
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
            const nombresWarn = warnings[`nombres-${silla}`];
            const apellidosWarn = warnings[`apellidos-${silla}`];
            const docWarn = warnings[`doc-${silla}`];
            const permiteAlfanumerico = esDocAlfanumerico(datos.tipoDocumento);

            return (
              <BentoCard
                key={silla}
                data-tour={index === 0 ? 'compra-pasajeros' : undefined}
                className="space-y-4 p-6"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="inline-flex items-center gap-2 font-display text-lg font-medium">
                    <User
                      className="h-4 w-4 text-muted-foreground"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span>Pasajero {index + 1}</span>
                  </h2>
                  <span className="tabular-nums rounded-sm bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary dark:text-secondary">
                    Asiento {silla}
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label
                    htmlFor={`pasajero-nombres-${silla}`}
                    className="block space-y-1 text-xs font-medium text-muted-foreground"
                  >
                    <span>Nombres</span>
                    <input
                      id={`pasajero-nombres-${silla}`}
                      name={`pasajero-nombres-${silla}`}
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      aria-invalid={Boolean(nombresWarn)}
                      value={datos.nombres}
                      onChange={(e) =>
                        handleNombresChange(silla, e.target.value)
                      }
                      placeholder="Ej. Laura Camila"
                      className="h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    {nombresWarn && (
                      <p
                        role="alert"
                        className="pt-0.5 text-xs font-medium text-destructive"
                      >
                        {nombresWarn}
                      </p>
                    )}
                  </label>

                  <label
                    htmlFor={`pasajero-apellidos-${silla}`}
                    className="block space-y-1 text-xs font-medium text-muted-foreground"
                  >
                    <span>Apellidos</span>
                    <input
                      id={`pasajero-apellidos-${silla}`}
                      name={`pasajero-apellidos-${silla}`}
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      aria-invalid={Boolean(apellidosWarn)}
                      value={datos.apellidos}
                      onChange={(e) =>
                        handleApellidosChange(silla, e.target.value)
                      }
                      placeholder="Ej. Gómez Rodríguez"
                      className="h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    {apellidosWarn && (
                      <p
                        role="alert"
                        className="pt-0.5 text-xs font-medium text-destructive"
                      >
                        {apellidosWarn}
                      </p>
                    )}
                  </label>

                  <div className="space-y-1">
                    <label
                      htmlFor={`pasajero-tipo-${silla}`}
                      className="block text-xs font-medium text-muted-foreground"
                    >
                      Tipo de documento
                    </label>
                    <SelectPopover
                      id={`pasajero-tipo-${silla}`}
                      ariaLabel="Tipo de documento"
                      value={datos.tipoDocumento}
                      options={TIPOS_DOCUMENTO_OPTIONS}
                      onChange={(tipo) => handleTipoDocChange(silla, tipo)}
                    />
                  </div>

                  <label
                    htmlFor={`pasajero-doc-${silla}`}
                    className="block space-y-1 text-xs font-medium text-muted-foreground"
                  >
                    <span>Número de documento</span>
                    <input
                      id={`pasajero-doc-${silla}`}
                      name={`pasajero-doc-${silla}`}
                      type="text"
                      inputMode={permiteAlfanumerico ? 'text' : 'numeric'}
                      pattern={
                        permiteAlfanumerico
                          ? '[A-Za-z0-9]{5,20}'
                          : '[0-9]{5,12}'
                      }
                      maxLength={permiteAlfanumerico ? 20 : 12}
                      required
                      aria-invalid={Boolean(docWarn)}
                      value={datos.numeroDocumento}
                      onChange={(e) => handleDocChange(silla, e.target.value)}
                      placeholder={permiteAlfanumerico ? 'Ej. AO482915' : 'Número de documento'}
                      className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    {docWarn && (
                      <p
                        role="alert"
                        className="pt-0.5 text-xs font-medium text-destructive"
                      >
                        {docWarn}
                      </p>
                    )}
                  </label>
                </div>
              </BentoCard>
            );
          })}

          {user?.correo && (
            <BentoCard
              data-tour="compra-contacto"
              className="flex items-center gap-3 px-5 py-4 text-xs text-muted-foreground sm:px-6"
            >
              <Mail
                className="h-4 w-4 shrink-0 text-muted-foreground"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>
                Al confirmar el pago enviaremos tus tiquetes al correo de tu
                cuenta:{' '}
                <strong className="font-medium text-foreground">
                  {user.correo}
                </strong>
                .
              </span>
            </BentoCard>
          )}
        </form>

        {/* Resumen lateral sticky */}
        <div className="lg:sticky lg:top-24">
          <BentoCard data-tour="compra-resumen" className="space-y-5 p-6">
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">
                Resumen de compra
              </p>
              <p className="tabular-nums font-display text-lg font-medium">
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
                    className="tabular-nums rounded-sm bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary dark:text-secondary"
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
                <dd className="tabular-nums font-display text-2xl font-medium">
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
                <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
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
