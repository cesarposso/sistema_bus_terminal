import { type FormEvent, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Mail, Phone, User } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import { useViajes } from '@/hooks/useViajes';
import { formatTimeShort } from '@/lib/date';

const FALLBACK_PRICE = 65_000;
const TIPOS_DOCUMENTO = ['CC', 'CE', 'TI', 'Pasaporte'] as const;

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

export function Compra() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { data: viajes = [] } = useViajes();

  const idViaje = searchParams.get('viaje');
  const rawSillas = searchParams.get('sillas') ?? '';

  const sillasSeleccionadas = useMemo(() => {
    const parsed = rawSillas
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    return parsed.length > 0 ? parsed : ['12'];
  }, [rawSillas]);

  const esDemo = rawSillas.trim().length === 0;
  const viaje = viajes.find((v) => String(v.idViaje) === idViaje);
  const price = viaje?.precio ?? FALLBACK_PRICE;
  const total = sillasSeleccionadas.length * price;

  const arrival =
    viaje?.duracionMin !== undefined
      ? formatTimeShort(
          new Date(
            new Date(viaje.fechaSalida).getTime() + viaje.duracionMin * 60_000,
          ).toISOString(),
        )
      : null;

  const [pasajeros, setPasajeros] = useState<Record<string, PasajeroForm>>({});
  const [correo, setCorreo] = useState('');
  const [telefono, setTelefono] = useState('');

  const updatePasajero = (
    silla: string,
    field: keyof PasajeroForm,
    value: string,
  ) => {
    setPasajeros((prev) => ({
      ...prev,
      [silla]: {
        ...(prev[silla] ?? EMPTY_PASAJERO),
        [field]: value,
      },
    }));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const params = new URLSearchParams({
      sillas: sillasSeleccionadas.join(','),
    });
    if (idViaje) params.set('viaje', idViaje);
    navigate(`/pago?${params.toString()}`);
  };

  const asientosUrl = idViaje ? `/asientos?viaje=${idViaje}` : '/asientos';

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

      {esDemo && (
        <BentoCard className="flex flex-wrap items-center justify-between gap-3 border-dashed px-5 py-3.5 text-xs text-muted-foreground">
          <span>
            Vista previa sin sillas seleccionadas (usando asiento 12 de
            ejemplo).
          </span>
          <Link
            to="/asientos"
            className="font-medium text-foreground underline-offset-4 hover:underline dark:text-secondary"
          >
            Elegir sillas reales
          </Link>
        </BentoCard>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        {/* Formularios de pasajeros y contacto */}
        <form id="form-compra" onSubmit={handleSubmit} className="space-y-4">
          {sillasSeleccionadas.map((silla, index) => {
            const datos = pasajeros[silla] ?? EMPTY_PASAJERO;
            return (
              <BentoCard key={silla} className="space-y-4 p-5 sm:p-6">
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
                      value={datos.nombreCompleto}
                      onChange={(e) =>
                        updatePasajero(silla, 'nombreCompleto', e.target.value)
                      }
                      placeholder="Nombre y apellidos"
                      className="h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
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
                        updatePasajero(
                          silla,
                          'tipoDocumento',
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
                      inputMode="numeric"
                      required
                      value={datos.numeroDocumento}
                      onChange={(e) =>
                        updatePasajero(silla, 'numeroDocumento', e.target.value)
                      }
                      placeholder="1098742310"
                      className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </label>
                </div>
              </BentoCard>
            );
          })}

          <BentoCard className="space-y-4 p-5 sm:p-6">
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
                  required
                  value={correo}
                  onChange={(e) => setCorreo(e.target.value)}
                  placeholder="pasajero@correo.com"
                  className="h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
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
                  required
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  placeholder="300 123 4567"
                  className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </label>
            </div>
          </BentoCard>
        </form>

        {/* Resumen lateral sticky */}
        <div className="lg:sticky lg:top-24">
          <BentoCard className="space-y-5 p-6">
            <div className="space-y-1">
              <p className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                Resumen de compra
              </p>
              {viaje ? (
                <>
                  <p className="tabular-nums font-display text-lg font-semibold">
                    {formatTimeShort(viaje.fechaSalida)}
                    {arrival && ` → ${arrival}`}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {viaje.origen} → {viaje.destino}
                    {viaje.placaBus && ` · Bus ${viaje.placaBus}`}
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Viaje no seleccionado · tarifa base {formatCop(FALLBACK_PRICE)}
                </p>
              )}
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
                className="w-full border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
              >
                <span>Continuar al pago</span>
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
