import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Bus,
  MapPin,
  Pencil,
  Plus,
  Route,
  Search,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { createPortal } from 'react-dom';

import {
  type BusRespuesta,
  type CategoriaLicencia,
  type ConductorRespuesta,
  type EstadoBus,
  type EstadoConductor,
  type EstadoUsuario,
  type RutaRespuesta,
  type TipoDocumento,
  type Usuario,
} from '@/api';
import { EmptyState } from '@/components/shared/EmptyState';
import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import {
  DatePickerPopover,
  type SelectOption,
  SelectPopover,
} from '@/components/ui/popover-dropdown';
import {
  useCambiarEstadoUsuario,
  useUsuariosAdmin,
} from '@/hooks/useUsuarios';
import {
  useActivarRuta,
  useActualizarConductor,
  useAsignarBus,
  useAsignarConductor,
  useBuses,
  useCambiarEstadoBus,
  useCambiarEstadoConductor,
  useCiudades,
  useConductores,
  useCrearBus,
  useCrearCiudad,
  useCrearConductor,
  useCrearRuta,
  useDesactivarRuta,
  useModificarRuta,
  useRutas,
  useViajesAdmin,
} from '@/hooks/useViajes';
import { formatTimeShort } from '@/lib/date';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/store/auth.store';
import type { Viaje } from '@/types';
import {
  classifyOperationError,
  type FormFeedback,
  type PanelNotice,
} from './operationErrors';

function formatDateShortBogota(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    day: '2-digit',
    month: 'short',
  }).format(date);
}

function formatDateFullBogota(iso: string): string {
  const ymd = iso.slice(0, 10);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(ymd)
    ? new Date(`${ymd}T12:00:00Z`)
    : new Date(iso);
  if (Number.isNaN(date.getTime())) return ymd;
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function formatEnumLabel(value: string): string {
  const lower = value.replace(/_/g, ' ').toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function NoticeBanner({
  notice,
  action,
  onClose,
}: {
  notice: PanelNotice | null;
  action?: { label: string; onClick: () => void } | null;
  onClose: () => void;
}) {
  if (!notice) return null;
  return (
    <div
      role={notice.tone === 'success' ? 'status' : 'alert'}
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 rounded-sm border px-4 py-2.5 text-xs',
        notice.tone === 'success' &&
          'border-primary/25 bg-primary/8 text-foreground dark:border-secondary/30 dark:bg-secondary/10',
        notice.tone === 'warning' &&
          'border-warning/35 bg-warning/10 text-warning',
        notice.tone === 'danger' &&
          'border-destructive/35 bg-destructive/10 text-destructive',
      )}
    >
      <span className="flex-1">{notice.message}</span>
      <div className="flex items-center gap-2">
        {action && (
          <button
            type="button"
            onClick={action.onClick}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-current/30 bg-background/60 px-2.5 py-1 text-xs font-medium transition-colors duration-150 hover:bg-background"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>{action.label}</span>
          </button>
        )}
        <button
          type="button"
          aria-label="Cerrar aviso"
          onClick={onClose}
          className="cursor-pointer rounded-sm p-0.5 hover:bg-muted"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function FormErrorAlert({ error }: { error: FormFeedback | null }) {
  if (!error) return null;
  return (
    <div
      role="alert"
      className={cn(
        'flex items-start gap-2 rounded-sm border px-3 py-2 text-xs',
        error.isConflict
          ? 'border-warning/35 bg-warning/10 text-warning'
          : 'border-destructive/35 bg-destructive/10 text-destructive',
      )}
    >
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{error.message}</span>
    </div>
  );
}

function SimpleModal({
  open,
  title,
  busy,
  maxWidthClass = 'max-w-md',
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  busy: boolean;
  maxWidthClass?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [busy, onClose, open]);

  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div
        className={cn(
          'max-h-[90svh] w-full overflow-y-auto overscroll-contain rounded-lg',
          maxWidthClass,
        )}
      >
        <BentoCard className="space-y-4 p-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-medium">{title}</h3>
            <button
              type="button"
              aria-label="Cerrar modal"
              disabled={busy}
              onClick={onClose}
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
            >
              <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
          {children}
        </BentoCard>
      </div>
    </div>,
    document.body,
  );
}

/* ====================================================== REASIGNAR VIAJES */

function ReasignarViajesModal({
  open,
  title,
  resourceLabel,
  targetStatus,
  viajes,
  replacementOptions,
  emptyReplacementsMessage,
  busy,
  error,
  onReassignOne,
  onReassignAll,
  onClose,
}: {
  open: boolean;
  title: string;
  resourceLabel: string;
  targetStatus: string | null;
  viajes: Viaje[];
  replacementOptions: readonly SelectOption[];
  emptyReplacementsMessage: string;
  busy: boolean;
  error: FormFeedback | null;
  onReassignOne: (idViaje: number, replacementId: number) => Promise<void>;
  onReassignAll: (replacementId: number) => Promise<void>;
  onClose: () => void;
}) {
  const defaultOption = replacementOptions[0]?.value ?? '';
  const [bulkTarget, setBulkTarget] = useState(defaultOption);
  const [rowTargets, setRowTargets] = useState<Record<number, string>>({});

  const effectiveBulk = replacementOptions.some((o) => o.value === bulkTarget)
    ? bulkTarget
    : defaultOption;

  const programados = useMemo(
    () => viajes.filter((v) => v.estado === 'PROGRAMADO'),
    [viajes],
  );
  const enCurso = useMemo(
    () => viajes.filter((v) => v.estado === 'EN_CURSO'),
    [viajes],
  );

  return (
    <SimpleModal
      open={open}
      title={title}
      busy={busy}
      maxWidthClass="max-w-xl"
      onClose={onClose}
    >
      <div className="space-y-4">
        {targetStatus && (
          <p className="rounded-sm border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-foreground">
            Al reasignar todos los viajes pendientes, el estado se cambiará
            automáticamente a{' '}
            <span className="font-medium">{formatEnumLabel(targetStatus)}</span>.
          </p>
        )}

        {viajes.length === 0 ? (
          <p className="rounded-sm border border-border bg-background/40 px-4 py-6 text-center text-sm text-muted-foreground">
            Ya no hay viajes pendientes asignados.
          </p>
        ) : (
          <>
            {programados.length > 0 && replacementOptions.length === 0 && (
              <div className="rounded-sm border border-destructive/35 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
                {emptyReplacementsMessage}
              </div>
            )}

            {programados.length > 0 && replacementOptions.length > 0 && (
              <div className="space-y-2 rounded-md border border-border/80 bg-background/45 p-3">
                <p className="text-xs font-medium text-muted-foreground">
                  Reasignación rápida ({programados.length}{' '}
                  {programados.length === 1
                    ? 'viaje programado'
                    : 'viajes programados'}
                  )
                </p>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <SelectPopover
                      ariaLabel={`Nuevo ${resourceLabel} para todos los viajes`}
                      value={effectiveBulk}
                      options={replacementOptions}
                      onChange={setBulkTarget}
                      disabled={busy}
                      triggerClassName="h-10 text-xs"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || !effectiveBulk}
                    onClick={() =>
                      void onReassignAll(Number(effectiveBulk))
                    }
                    className="shrink-0 border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
                  >
                    {busy
                      ? 'Reasignando...'
                      : targetStatus && enCurso.length === 0
                        ? `Reasignar todos y pasar a ${formatEnumLabel(targetStatus)}`
                        : 'Reasignar todos'}
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              {viajes.map((viaje) => {
                const selectedVal =
                  rowTargets[viaje.idViaje] &&
                  replacementOptions.some(
                    (o) => o.value === rowTargets[viaje.idViaje],
                  )
                    ? rowTargets[viaje.idViaje]
                    : effectiveBulk;
                const isEnCurso = viaje.estado === 'EN_CURSO';

                return (
                  <div
                    key={viaje.idViaje}
                    className="space-y-2 rounded-md border border-border/70 bg-background/35 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-display text-sm font-semibold text-foreground">
                          #{viaje.idViaje} · {viaje.origen} → {viaje.destino}
                        </p>
                        <p className="tabular-nums text-xs text-muted-foreground">
                          {formatDateShortBogota(viaje.fechaHoraSalida)} ·{' '}
                          {formatTimeShort(viaje.fechaHoraSalida)}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'inline-flex rounded-sm px-2 py-0.5 text-xs font-medium',
                          isEnCurso
                            ? 'bg-warning/12 text-warning'
                            : 'bg-primary/10 text-primary dark:bg-secondary/12 dark:text-secondary',
                        )}
                      >
                        {formatEnumLabel(viaje.estado)}
                      </span>
                    </div>

                    {isEnCurso ? (
                      <p className="text-xs text-muted-foreground">
                        Este viaje ya está en curso. Finalízalo desde la pestaña
                        Viajes para poder cambiar el estado.
                      </p>
                    ) : replacementOptions.length > 0 ? (
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <div className="min-w-0 flex-1">
                          <SelectPopover
                            ariaLabel={`Nuevo ${resourceLabel} para viaje #${viaje.idViaje}`}
                            value={selectedVal}
                            options={replacementOptions}
                            onChange={(val) =>
                              setRowTargets((prev) => ({
                                ...prev,
                                [viaje.idViaje]: val,
                              }))
                            }
                            disabled={busy}
                            triggerClassName="h-8 text-xs"
                          />
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy || !selectedVal}
                          onClick={() =>
                            void onReassignOne(
                              viaje.idViaje,
                              Number(selectedVal),
                            )
                          }
                          className="shrink-0"
                        >
                          Reasignar
                        </Button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </>
        )}

        <FormErrorAlert error={error} />

        <div className="flex justify-end pt-1">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onClose}
          >
            Cerrar
          </Button>
        </div>
      </div>
    </SimpleModal>
  );
}

/* ================================================================ RUTAS */

export function RutasAdminTab() {
  const { data: rutas = [], isLoading, isError, refetch } = useRutas(true);
  const { data: ciudades = [] } = useCiudades();
  const crearRuta = useCrearRuta();
  const modificarRuta = useModificarRuta();
  const activarRuta = useActivarRuta();
  const desactivarRuta = useDesactivarRuta();
  const crearCiudad = useCrearCiudad();

  const [notice, setNotice] = useState<PanelNotice | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRuta, setEditingRuta] = useState<RutaRespuesta | null>(null);
  const [formError, setFormError] = useState<FormFeedback | null>(null);
  const [idOrigen, setIdOrigen] = useState('');
  const [idDestino, setIdDestino] = useState('');
  const [distanciaKm, setDistanciaKm] = useState('');
  const [duracionMin, setDuracionMin] = useState('');
  const [precioBase, setPrecioBase] = useState('');

  const [cityModalOpen, setCityModalOpen] = useState(false);
  const [cityName, setCityName] = useState('');
  const [cityDept, setCityDept] = useState('');
  const [cityError, setCityError] = useState<FormFeedback | null>(null);

  const ciudadOptions = useMemo<SelectOption[]>(
    () =>
      ciudades.map((c) => ({
        value: String(c.idCiudad),
        label: c.departamento ? `${c.nombre} (${c.departamento})` : c.nombre,
      })),
    [ciudades],
  );

  const busy =
    crearRuta.isPending ||
    modificarRuta.isPending ||
    activarRuta.isPending ||
    desactivarRuta.isPending;

  const openCreate = () => {
    setEditingRuta(null);
    setIdOrigen(ciudades[0] ? String(ciudades[0].idCiudad) : '');
    setIdDestino(ciudades[1] ? String(ciudades[1].idCiudad) : '');
    setDistanciaKm('400');
    setDuracionMin('480');
    setPrecioBase('95000');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (ruta: RutaRespuesta) => {
    setEditingRuta(ruta);
    setIdOrigen(String(ruta.idCiudadOrigen));
    setIdDestino(String(ruta.idCiudadDestino));
    setDistanciaKm(String(Number(ruta.distanciaKm)));
    setDuracionMin(String(ruta.duracionEstimadaMin));
    setPrecioBase(String(Number(ruta.precioBase)));
    setFormError(null);
    setModalOpen(true);
  };

  const openCreateCity = () => {
    setCityName('');
    setCityDept('');
    setCityError(null);
    setCityModalOpen(true);
  };

  const handleToggleEstado = async (ruta: RutaRespuesta) => {
    if (busy) return;
    setNotice(null);
    try {
      if (ruta.activa) {
        await desactivarRuta.mutateAsync(ruta.idRuta);
        setNotice({
          message: `Ruta ${ruta.ciudadOrigen.nombre} → ${ruta.ciudadDestino.nombre} desactivada.`,
          tone: 'success',
        });
      } else {
        await activarRuta.mutateAsync(ruta.idRuta);
        setNotice({
          message: `Ruta ${ruta.ciudadOrigen.nombre} → ${ruta.ciudadDestino.nombre} activada.`,
          tone: 'success',
        });
      }
    } catch (error) {
      const parsed = classifyOperationError(
        error,
        'No pudimos cambiar el estado de la ruta.',
      );
      setNotice({
        message: parsed.message,
        tone: parsed.isConflict ? 'warning' : 'danger',
      });
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    setFormError(null);
    try {
      if (editingRuta === null) {
        if (!idOrigen || !idDestino) {
          setFormError({
            message: 'Selecciona ciudad de origen y ciudad de destino.',
            isConflict: false,
          });
          return;
        }
        await crearRuta.mutateAsync({
          idCiudadOrigen: Number(idOrigen),
          idCiudadDestino: Number(idDestino),
          distanciaKm: Number(distanciaKm),
          duracionEstimadaMin: Number(duracionMin),
          precioBase: Number(precioBase),
        });
        setNotice({ message: 'Ruta registrada correctamente.', tone: 'success' });
      } else {
        await modificarRuta.mutateAsync({
          idRuta: editingRuta.idRuta,
          body: {
            distanciaKm: Number(distanciaKm),
            duracionEstimadaMin: Number(duracionMin),
            precioBase: Number(precioBase),
          },
        });
        setNotice({
          message: `Ruta ${editingRuta.ciudadOrigen.nombre} → ${editingRuta.ciudadDestino.nombre} actualizada.`,
          tone: 'success',
        });
      }
      setModalOpen(false);
    } catch (error) {
      setFormError(
        classifyOperationError(
          error,
          editingRuta === null
            ? 'No pudimos crear la ruta.'
            : 'No pudimos modificar la ruta.',
        ),
      );
    }
  };

  const handleCreateCity = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (crearCiudad.isPending) return;
    setCityError(null);
    try {
      const creada = await crearCiudad.mutateAsync({
        nombre: cityName.trim(),
        departamento: cityDept.trim(),
      });
      setCityModalOpen(false);
      setNotice({
        message: `Ciudad ${creada.nombre} (${creada.departamento}) registrada.`,
        tone: 'success',
      });
    } catch (error) {
      setCityError(
        classifyOperationError(error, 'No pudimos registrar la ciudad.'),
      );
    }
  };

  return (
    <BentoCard className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="inline-flex items-center gap-2 font-display text-lg font-medium">
          <Route
            className="h-4 w-4 text-muted-foreground" strokeWidth={1.5}
            aria-hidden="true"
          />
          <span>Gestión de rutas</span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={openCreateCity}
          >
            <MapPin className="h-4 w-4" aria-hidden="true" />
            <span>Nueva ciudad</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={openCreate}
            className="border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span>Nueva ruta</span>
          </Button>
        </div>
      </div>

      <NoticeBanner notice={notice} onClose={() => setNotice(null)} />

      {isLoading ? (
        <p className="py-6 text-sm text-muted-foreground">Cargando rutas...</p>
      ) : isError ? (
        <EmptyState
          icon={AlertTriangle}
          tone="danger"
          title="No pudimos cargar las rutas"
          description="Reintenta consultar las rutas registradas."
          action={{ label: 'Reintentar', onClick: () => void refetch() }}
          className="border-dashed shadow-none"
        />
      ) : rutas.length === 0 ? (
        <EmptyState
          icon={Route}
          title="No hay rutas registradas"
          description="Crea la primera ruta entre dos ciudades para programar viajes."
          action={{ label: 'Nueva ruta', onClick: openCreate }}
          className="border-dashed shadow-none"
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead>
              <tr className="border-b border-border/60 text-xs font-medium text-muted-foreground">
                <th className="py-2.5 pr-4">Trayecto</th>
                <th className="px-3 py-2.5">Distancia</th>
                <th className="px-3 py-2.5">Duración</th>
                <th className="px-3 py-2.5">Tarifa base</th>
                <th className="px-3 py-2.5">Estado</th>
                <th className="py-2.5 pl-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {rutas.map((ruta) => (
                <tr
                  key={ruta.idRuta}
                  className="border-b border-border/50 transition-colors hover:bg-muted/60"
                >
                  <td className="py-3 pr-4 font-display font-semibold">
                    {ruta.ciudadOrigen.nombre} → {ruta.ciudadDestino.nombre}
                  </td>
                  <td className="tabular-nums px-3 py-3 text-muted-foreground">
                    {Number(ruta.distanciaKm)} km
                  </td>
                  <td className="tabular-nums px-3 py-3 text-muted-foreground">
                    {ruta.duracionEstimadaMin} min
                  </td>
                  <td className="tabular-nums px-3 py-3 font-medium">
                    ${Number(ruta.precioBase).toLocaleString('es-CO')}
                  </td>
                  <td className="px-3 py-3">
                    <span
                      className={cn(
                        'inline-flex rounded-sm px-2 py-0.5 text-xs font-medium',
                        ruta.activa
                          ? 'bg-primary/10 text-primary dark:bg-secondary/12 dark:text-secondary'
                          : 'bg-destructive/12 text-destructive',
                      )}
                    >
                      {ruta.activa ? 'Activa' : 'Inactiva'}
                    </span>
                  </td>
                  <td className="py-3 pl-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        aria-label={`Editar ruta ${ruta.ciudadOrigen.nombre} a ${ruta.ciudadDestino.nombre}`}
                        title="Editar tarifa, distancia o duración"
                        disabled={busy}
                        onClick={() => openEdit(ruta)}
                        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void handleToggleEstado(ruta)}
                      >
                        {ruta.activa ? 'Desactivar' : 'Activar'}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <SimpleModal
        open={modalOpen}
        title={
          editingRuta === null
            ? 'Nueva ruta'
            : `Editar ${editingRuta.ciudadOrigen.nombre} → ${editingRuta.ciudadDestino.nombre}`
        }
        busy={crearRuta.isPending || modificarRuta.isPending}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          {editingRuta === null ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="ruta-ciudad-origen"
                  className="block text-xs font-medium text-muted-foreground"
                >
                  Ciudad origen
                </label>
                <SelectPopover
                  id="ruta-ciudad-origen"
                  ariaLabel="Ciudad origen"
                  placeholder="Selecciona origen"
                  value={idOrigen}
                  options={ciudadOptions}
                  onChange={setIdOrigen}
                  triggerClassName="h-10"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="ruta-ciudad-destino"
                  className="block text-xs font-medium text-muted-foreground"
                >
                  Ciudad destino
                </label>
                <SelectPopover
                  id="ruta-ciudad-destino"
                  ariaLabel="Ciudad destino"
                  placeholder="Selecciona destino"
                  value={idDestino}
                  options={ciudadOptions}
                  onChange={setIdDestino}
                  triggerClassName="h-10"
                />
              </div>
            </div>
          ) : (
            <p className="rounded-sm border border-border/70 bg-background/40 px-3 py-2 text-xs text-muted-foreground">
              Los cambios aplican a los viajes nuevos; los viajes ya programados
              conservan su tarifa y hora de llegada.
            </p>
          )}
          <div className="grid grid-cols-3 gap-3">
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span>Distancia (km)</span>
              <input
                type="number"
                required
                min={1}
                step="0.01"
                value={distanciaKm}
                onChange={(e) => setDistanciaKm(e.target.value)}
                className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span>Duración (min)</span>
              <input
                type="number"
                required
                min={1}
                max={4320}
                value={duracionMin}
                onChange={(e) => setDuracionMin(e.target.value)}
                className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span>Tarifa base</span>
              <input
                type="number"
                required
                min={1000}
                step="any"
                value={precioBase}
                onChange={(e) => setPrecioBase(e.target.value)}
                className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              />
            </label>
          </div>
          <FormErrorAlert error={formError} />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={crearRuta.isPending || modificarRuta.isPending}
              onClick={() => setModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={crearRuta.isPending || modificarRuta.isPending}
              className="border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
            >
              {crearRuta.isPending || modificarRuta.isPending
                ? 'Guardando...'
                : editingRuta === null
                  ? 'Crear ruta'
                  : 'Guardar cambios'}
            </Button>
          </div>
        </form>
      </SimpleModal>

      <SimpleModal
        open={cityModalOpen}
        title="Nueva ciudad"
        busy={crearCiudad.isPending}
        onClose={() => setCityModalOpen(false)}
      >
        <form onSubmit={(e) => void handleCreateCity(e)} className="space-y-3">
          <label className="block space-y-1 text-xs font-medium text-muted-foreground">
            <span>Nombre de la ciudad</span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              placeholder="Ej. Pereira"
              value={cityName}
              onChange={(e) => setCityName(e.target.value)}
              className="h-10 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium text-muted-foreground">
            <span>Departamento</span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              placeholder="Ej. Risaralda"
              value={cityDept}
              onChange={(e) => setCityDept(e.target.value)}
              className="h-10 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
            />
          </label>
          <FormErrorAlert error={cityError} />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={crearCiudad.isPending}
              onClick={() => setCityModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={crearCiudad.isPending}
              className="border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
            >
              {crearCiudad.isPending ? 'Guardando...' : 'Registrar ciudad'}
            </Button>
          </div>
        </form>
      </SimpleModal>
    </BentoCard>
  );
}

/* ================================================================= BUSES */

const ESTADOS_BUS_OPTIONS: readonly SelectOption<EstadoBus>[] = [
  { value: 'ACTIVO', label: 'Activo' },
  { value: 'EN_MANTENIMIENTO', label: 'En mantenimiento' },
  { value: 'INACTIVO', label: 'Inactivo' },
];

export function BusesAdminTab() {
  const { data: buses = [], isLoading, isError, refetch } = useBuses();
  const { data: viajesProgramados = [] } = useViajesAdmin({
    estado: 'PROGRAMADO',
  });
  const { data: viajesEnCurso = [] } = useViajesAdmin({ estado: 'EN_CURSO' });
  const viajes = useMemo(
    () => [...viajesProgramados, ...viajesEnCurso],
    [viajesEnCurso, viajesProgramados],
  );
  const crearBus = useCrearBus();
  const cambiarEstado = useCambiarEstadoBus();
  const asignarBus = useAsignarBus();

  const [notice, setNotice] = useState<PanelNotice | null>(null);
  const [noticeAction, setNoticeAction] = useState<{
    label: string;
    onClick: () => void;
  } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState<FormFeedback | null>(null);
  const [placa, setPlaca] = useState('');
  const [numeroInterno, setNumeroInterno] = useState('');
  const [marca, setMarca] = useState('');
  const [modelo, setModelo] = useState('2024');
  const [capacidad, setCapacidad] = useState('40');

  const [reassignBusId, setReassignBusId] = useState<number | null>(null);
  const [pendingBusStatus, setPendingBusStatus] = useState<EstadoBus | null>(
    null,
  );
  const [reassignError, setReassignError] = useState<FormFeedback | null>(null);

  const pendingByBus = useMemo(() => {
    const map = new Map<number, Viaje[]>();
    for (const v of viajes) {
      if (
        v.idBus != null &&
        (v.estado === 'PROGRAMADO' || v.estado === 'EN_CURSO')
      ) {
        const list = map.get(v.idBus) ?? [];
        list.push(v);
        map.set(v.idBus, list);
      }
    }
    return map;
  }, [viajes]);

  const reassignBus = useMemo(
    () => buses.find((b) => b.idBus === reassignBusId) ?? null,
    [buses, reassignBusId],
  );
  const reassignBusViajes = useMemo(
    () => (reassignBusId != null ? (pendingByBus.get(reassignBusId) ?? []) : []),
    [pendingByBus, reassignBusId],
  );
  const replacementBusOptions = useMemo<SelectOption[]>(
    () =>
      buses
        .filter((b) => b.estado === 'ACTIVO' && b.idBus !== reassignBusId)
        .map((b) => ({
          value: String(b.idBus),
          label: `${b.placa} · ${b.marca} (${b.capacidad} sillas)`,
        })),
    [buses, reassignBusId],
  );

  const busy =
    crearBus.isPending || cambiarEstado.isPending || asignarBus.isPending;

  const openCreate = () => {
    setPlaca('');
    setNumeroInterno('');
    setMarca('');
    setModelo('2024');
    setCapacidad('40');
    setFormError(null);
    setModalOpen(true);
  };

  const openReassignModal = (bus: BusRespuesta, nextStatus: EstadoBus | null) => {
    setReassignBusId(bus.idBus);
    setPendingBusStatus(nextStatus);
    setReassignError(null);
  };

  const handleEstadoChange = async (bus: BusRespuesta, estado: EstadoBus) => {
    if (busy || bus.estado === estado) return;
    setNotice(null);
    setNoticeAction(null);
    try {
      await cambiarEstado.mutateAsync({ idBus: bus.idBus, estado });
      setNotice({
        message: `Estado del bus ${bus.placa} actualizado a ${formatEnumLabel(estado)}.`,
        tone: 'success',
      });
    } catch (error) {
      const parsed = classifyOperationError(
        error,
        'No pudimos cambiar el estado del bus.',
      );
      setNotice({
        message: parsed.message,
        tone: parsed.isConflict ? 'warning' : 'danger',
      });
      if (parsed.isConflict && (pendingByBus.get(bus.idBus)?.length ?? 0) > 0) {
        setNoticeAction({
          label: 'Reasignar viajes',
          onClick: () => openReassignModal(bus, estado),
        });
      }
    }
  };

  const handleReassignBusOne = async (idViaje: number, newBusId: number) => {
    if (!reassignBus || busy) return;
    setReassignError(null);
    try {
      await asignarBus.mutateAsync({ idViaje, idBus: newBusId });
      const remaining = reassignBusViajes.filter((v) => v.idViaje !== idViaje);
      if (remaining.length === 0 && pendingBusStatus) {
        await cambiarEstado.mutateAsync({
          idBus: reassignBus.idBus,
          estado: pendingBusStatus,
        });
        setNotice({
          message: `Viajes reasignados y bus ${reassignBus.placa} actualizado a ${formatEnumLabel(pendingBusStatus)}.`,
          tone: 'success',
        });
        setNoticeAction(null);
        setReassignBusId(null);
        setPendingBusStatus(null);
      } else {
        setNotice({
          message: `Viaje #${idViaje} reasignado correctamente.`,
          tone: 'success',
        });
      }
    } catch (error) {
      setReassignError(
        classifyOperationError(error, 'No pudimos reasignar el bus.'),
      );
    }
  };

  const handleReassignBusAll = async (newBusId: number) => {
    if (!reassignBus || busy) return;
    const programados = reassignBusViajes.filter(
      (v) => v.estado === 'PROGRAMADO',
    );
    const hasEnCurso = reassignBusViajes.some((v) => v.estado === 'EN_CURSO');
    setReassignError(null);
    try {
      for (const viaje of programados) {
        await asignarBus.mutateAsync({
          idViaje: viaje.idViaje,
          idBus: newBusId,
        });
      }
      if (!hasEnCurso && pendingBusStatus) {
        await cambiarEstado.mutateAsync({
          idBus: reassignBus.idBus,
          estado: pendingBusStatus,
        });
        setNotice({
          message: `${programados.length} viajes reasignados y bus ${reassignBus.placa} actualizado a ${formatEnumLabel(pendingBusStatus)}.`,
          tone: 'success',
        });
        setNoticeAction(null);
        setReassignBusId(null);
        setPendingBusStatus(null);
      } else {
        setNotice({
          message: `${programados.length} viajes programados reasignados.`,
          tone: 'success',
        });
        if (!hasEnCurso) {
          setReassignBusId(null);
        }
      }
    } catch (error) {
      setReassignError(
        classifyOperationError(
          error,
          'No pudimos reasignar todos los viajes del bus.',
        ),
      );
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    setFormError(null);
    try {
      await crearBus.mutateAsync({
        placa: placa.trim().toUpperCase(),
        numeroInterno: numeroInterno.trim().toUpperCase(),
        marca: marca.trim(),
        modelo: Number(modelo),
        capacidad: Number(capacidad),
      });
      setModalOpen(false);
      setNotice({ message: 'Bus registrado correctamente.', tone: 'success' });
      setNoticeAction(null);
    } catch (error) {
      setFormError(classifyOperationError(error, 'No pudimos registrar el bus.'));
    }
  };

  return (
    <BentoCard className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="inline-flex items-center gap-2 font-display text-lg font-medium">
          <Bus
            className="h-4 w-4 text-muted-foreground" strokeWidth={1.5}
            aria-hidden="true"
          />
          <span>Gestión de flota</span>
        </h2>
        <Button
          type="button"
          size="sm"
          onClick={openCreate}
          className="border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Nuevo bus</span>
        </Button>
      </div>

      <NoticeBanner
        notice={notice}
        action={noticeAction}
        onClose={() => {
          setNotice(null);
          setNoticeAction(null);
        }}
      />

      {isLoading ? (
        <p className="py-6 text-sm text-muted-foreground">Cargando buses...</p>
      ) : isError ? (
        <EmptyState
          icon={AlertTriangle}
          tone="danger"
          title="No pudimos cargar los buses"
          description="Reintenta consultar la flota registrada."
          action={{ label: 'Reintentar', onClick: () => void refetch() }}
          className="border-dashed shadow-none"
        />
      ) : buses.length === 0 ? (
        <EmptyState
          icon={Bus}
          title="No hay buses registrados"
          description="Registra el primer vehículo para asignarlo a los viajes."
          action={{ label: 'Nuevo bus', onClick: openCreate }}
          className="border-dashed shadow-none"
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[660px] text-left text-sm">
            <thead>
              <tr className="border-b border-border/60 text-xs font-medium text-muted-foreground">
                <th className="py-2.5 pr-4">Placa y número</th>
                <th className="px-3 py-2.5">Marca / Modelo</th>
                <th className="px-3 py-2.5">Capacidad</th>
                <th className="px-3 py-2.5">Viajes asignados</th>
                <th className="px-3 py-2.5">Estado</th>
                <th className="py-2.5 pl-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {buses.map((bus) => {
                const pendingCount = pendingByBus.get(bus.idBus)?.length ?? 0;
                return (
                  <tr
                    key={bus.idBus}
                    className="border-b border-border/50 transition-colors hover:bg-muted/60"
                  >
                    <td className="py-3 pr-4">
                      <p className="tabular-nums font-display font-semibold">
                        {bus.placa}
                      </p>
                      <p className="tabular-nums text-xs text-muted-foreground">
                        Interno {bus.numeroInterno}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-muted-foreground">
                      {bus.marca} · {bus.modelo}
                    </td>
                    <td className="tabular-nums px-3 py-3 font-medium">
                      {bus.capacidad} sillas
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={cn(
                          'tabular-nums inline-flex rounded-sm px-2 py-0.5 text-xs font-medium',
                          pendingCount > 0
                            ? 'bg-warning/12 text-warning'
                            : 'bg-muted text-muted-foreground',
                        )}
                      >
                        {pendingCount > 0
                          ? `${pendingCount} ${pendingCount === 1 ? 'pendiente' : 'pendientes'}`
                          : 'Libre'}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="w-44">
                        <SelectPopover
                          ariaLabel={`Estado del bus ${bus.placa}`}
                          disabled={busy}
                          value={bus.estado}
                          options={ESTADOS_BUS_OPTIONS}
                          onChange={(est) => void handleEstadoChange(bus, est)}
                          triggerClassName="h-8 px-2.5 text-xs font-medium"
                        />
                      </div>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      {pendingCount > 0 ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => openReassignModal(bus, null)}
                        >
                          <ArrowLeftRight
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span>Reasignar</span>
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <SimpleModal
        open={modalOpen}
        title="Nuevo bus"
        busy={crearBus.isPending}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span>Placa (ej. SXT123)</span>
              <input
                type="text"
                required
                pattern="[A-Za-z]{3}[0-9]{3}"
                maxLength={6}
                value={placa}
                onChange={(e) => setPlaca(e.target.value.toUpperCase())}
                placeholder="SXT123"
                className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span>Número interno</span>
              <input
                type="text"
                required
                minLength={1}
                maxLength={20}
                value={numeroInterno}
                onChange={(e) => setNumeroInterno(e.target.value)}
                placeholder="BUS-04"
                className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span>Marca</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={50}
                value={marca}
                onChange={(e) => setMarca(e.target.value)}
                placeholder="Mercedes"
                className="h-10 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span>Modelo</span>
              <input
                type="number"
                required
                min={1990}
                max={2100}
                value={modelo}
                onChange={(e) => setModelo(e.target.value)}
                className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span>Capacidad</span>
              <input
                type="number"
                required
                min={4}
                max={60}
                value={capacidad}
                onChange={(e) => setCapacidad(e.target.value)}
                className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              />
            </label>
          </div>
          <FormErrorAlert error={formError} />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={crearBus.isPending}
              onClick={() => setModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={crearBus.isPending}
              className="border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
            >
              {crearBus.isPending ? 'Guardando...' : 'Registrar bus'}
            </Button>
          </div>
        </form>
      </SimpleModal>

      <ReasignarViajesModal
        open={reassignBus !== null}
        title={
          reassignBus ? `Reasignar viajes del bus ${reassignBus.placa}` : ''
        }
        resourceLabel="bus"
        targetStatus={pendingBusStatus}
        viajes={reassignBusViajes}
        replacementOptions={replacementBusOptions}
        emptyReplacementsMessage="No hay otros buses activos disponibles. Registra o activa otro bus primero."
        busy={asignarBus.isPending || cambiarEstado.isPending}
        error={reassignError}
        onReassignOne={handleReassignBusOne}
        onReassignAll={handleReassignBusAll}
        onClose={() => {
          setReassignBusId(null);
          setPendingBusStatus(null);
          setReassignError(null);
        }}
      />
    </BentoCard>
  );
}

/* ============================================================ CONDUCTORES */

const ESTADOS_CONDUCTOR_OPTIONS: readonly SelectOption<EstadoConductor>[] = [
  { value: 'ACTIVO', label: 'Activo' },
  { value: 'SUSPENDIDO', label: 'Suspendido' },
  { value: 'RETIRADO', label: 'Retirado' },
];
const TIPOS_DOC_COND_OPTIONS: readonly SelectOption<TipoDocumento>[] = [
  { value: 'CC', label: 'CC' },
  { value: 'CE', label: 'CE' },
  { value: 'PASAPORTE', label: 'Pasaporte' },
  { value: 'PPT', label: 'PPT' },
];
const CATEGORIAS_LIC_OPTIONS: readonly SelectOption<CategoriaLicencia>[] = [
  { value: 'C2', label: 'C2' },
  { value: 'C3', label: 'C3' },
  { value: 'C1', label: 'C1' },
];

export function ConductoresAdminTab() {
  const { data: conductores = [], isLoading, isError, refetch } =
    useConductores();
  const { data: viajesProgramados = [] } = useViajesAdmin({
    estado: 'PROGRAMADO',
  });
  const { data: viajesEnCurso = [] } = useViajesAdmin({ estado: 'EN_CURSO' });
  const viajes = useMemo(
    () => [...viajesProgramados, ...viajesEnCurso],
    [viajesEnCurso, viajesProgramados],
  );
  const crearConductor = useCrearConductor();
  const actualizarConductor = useActualizarConductor();
  const cambiarEstado = useCambiarEstadoConductor();
  const asignarConductor = useAsignarConductor();

  const [notice, setNotice] = useState<PanelNotice | null>(null);
  const [noticeAction, setNoticeAction] = useState<{
    label: string;
    onClick: () => void;
  } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ConductorRespuesta | null>(null);
  const [formError, setFormError] = useState<FormFeedback | null>(null);

  const [reassignConductorId, setReassignConductorId] = useState<number | null>(
    null,
  );
  const [pendingCondStatus, setPendingCondStatus] =
    useState<EstadoConductor | null>(null);
  const [reassignError, setReassignError] = useState<FormFeedback | null>(null);

  const [tipoDocumento, setTipoDocumento] = useState<TipoDocumento>('CC');
  const [numeroDocumento, setNumeroDocumento] = useState('');
  const [nombres, setNombres] = useState('');
  const [apellidos, setApellidos] = useState('');
  const [telefono, setTelefono] = useState('');
  const [numeroLicencia, setNumeroLicencia] = useState('');
  const [categoriaLicencia, setCategoriaLicencia] =
    useState<CategoriaLicencia>('C2');
  const [fechaVencimiento, setFechaVencimiento] = useState('2030-12-31');

  const pendingByConductor = useMemo(() => {
    const map = new Map<number, Viaje[]>();
    for (const v of viajes) {
      if (
        v.idConductor != null &&
        (v.estado === 'PROGRAMADO' || v.estado === 'EN_CURSO')
      ) {
        const list = map.get(v.idConductor) ?? [];
        list.push(v);
        map.set(v.idConductor, list);
      }
    }
    return map;
  }, [viajes]);

  const reassignConductor = useMemo(
    () =>
      conductores.find((c) => c.idConductor === reassignConductorId) ?? null,
    [conductores, reassignConductorId],
  );
  const reassignViajes = useMemo(
    () =>
      reassignConductorId != null
        ? (pendingByConductor.get(reassignConductorId) ?? [])
        : [],
    [pendingByConductor, reassignConductorId],
  );
  const replacementDriverOptions = useMemo<SelectOption[]>(
    () =>
      conductores
        .filter(
          (c) =>
            c.estado === 'ACTIVO' &&
            (c.categoriaLicencia === 'C2' || c.categoriaLicencia === 'C3') &&
            c.idConductor !== reassignConductorId,
        )
        .map((c) => ({
          value: String(c.idConductor),
          label: `${c.nombres} ${c.apellidos} (${c.categoriaLicencia})`,
        })),
    [conductores, reassignConductorId],
  );

  const busy =
    crearConductor.isPending ||
    actualizarConductor.isPending ||
    cambiarEstado.isPending ||
    asignarConductor.isPending;

  const openCreate = () => {
    setEditing(null);
    setTipoDocumento('CC');
    setNumeroDocumento('');
    setNombres('');
    setApellidos('');
    setTelefono('');
    setNumeroLicencia('');
    setCategoriaLicencia('C2');
    setFechaVencimiento('2030-12-31');
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (c: ConductorRespuesta) => {
    setEditing(c);
    setTipoDocumento(c.tipoDocumento);
    setNumeroDocumento(c.numeroDocumento);
    setNombres(c.nombres);
    setApellidos(c.apellidos);
    setTelefono(c.telefono);
    setNumeroLicencia(c.numeroLicencia);
    setCategoriaLicencia(c.categoriaLicencia);
    setFechaVencimiento(c.fechaVencimientoLicencia.slice(0, 10));
    setFormError(null);
    setModalOpen(true);
  };

  const openReassignModal = (
    c: ConductorRespuesta,
    nextStatus: EstadoConductor | null,
  ) => {
    setReassignConductorId(c.idConductor);
    setPendingCondStatus(nextStatus);
    setReassignError(null);
  };

  const handleEstadoChange = async (
    c: ConductorRespuesta,
    estado: EstadoConductor,
  ) => {
    if (busy || c.estado === estado) return;
    setNotice(null);
    setNoticeAction(null);
    try {
      await cambiarEstado.mutateAsync({
        idConductor: c.idConductor,
        estado,
      });
      setNotice({
        message: `Estado de ${c.nombres} ${c.apellidos} actualizado a ${formatEnumLabel(estado)}.`,
        tone: 'success',
      });
    } catch (error) {
      const parsed = classifyOperationError(
        error,
        'No pudimos cambiar el estado del conductor.',
      );
      setNotice({
        message: parsed.message,
        tone: parsed.isConflict ? 'warning' : 'danger',
      });
      if (
        parsed.isConflict &&
        (pendingByConductor.get(c.idConductor)?.length ?? 0) > 0
      ) {
        setNoticeAction({
          label: 'Reasignar viajes',
          onClick: () => openReassignModal(c, estado),
        });
      }
    }
  };

  const handleReassignDriverOne = async (
    idViaje: number,
    newConductorId: number,
  ) => {
    if (!reassignConductor || busy) return;
    setReassignError(null);
    try {
      await asignarConductor.mutateAsync({
        idViaje,
        idConductor: newConductorId,
      });
      const remaining = reassignViajes.filter((v) => v.idViaje !== idViaje);
      if (remaining.length === 0 && pendingCondStatus) {
        await cambiarEstado.mutateAsync({
          idConductor: reassignConductor.idConductor,
          estado: pendingCondStatus,
        });
        setNotice({
          message: `Viajes reasignados y estado de ${reassignConductor.nombres} ${reassignConductor.apellidos} actualizado a ${formatEnumLabel(pendingCondStatus)}.`,
          tone: 'success',
        });
        setNoticeAction(null);
        setReassignConductorId(null);
        setPendingCondStatus(null);
      } else {
        setNotice({
          message: `Viaje #${idViaje} reasignado correctamente.`,
          tone: 'success',
        });
      }
    } catch (error) {
      setReassignError(
        classifyOperationError(error, 'No pudimos reasignar el conductor.'),
      );
    }
  };

  const handleReassignDriverAll = async (newConductorId: number) => {
    if (!reassignConductor || busy) return;
    const programados = reassignViajes.filter(
      (v) => v.estado === 'PROGRAMADO',
    );
    const hasEnCurso = reassignViajes.some((v) => v.estado === 'EN_CURSO');
    setReassignError(null);
    try {
      for (const viaje of programados) {
        await asignarConductor.mutateAsync({
          idViaje: viaje.idViaje,
          idConductor: newConductorId,
        });
      }
      if (!hasEnCurso && pendingCondStatus) {
        await cambiarEstado.mutateAsync({
          idConductor: reassignConductor.idConductor,
          estado: pendingCondStatus,
        });
        setNotice({
          message: `${programados.length} viajes reasignados y estado de ${reassignConductor.nombres} ${reassignConductor.apellidos} actualizado a ${formatEnumLabel(pendingCondStatus)}.`,
          tone: 'success',
        });
        setNoticeAction(null);
        setReassignConductorId(null);
        setPendingCondStatus(null);
      } else {
        setNotice({
          message: `${programados.length} viajes programados reasignados.`,
          tone: 'success',
        });
        if (!hasEnCurso) {
          setReassignConductorId(null);
        }
      }
    } catch (error) {
      setReassignError(
        classifyOperationError(
          error,
          'No pudimos reasignar todos los viajes del conductor.',
        ),
      );
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    setFormError(null);
    try {
      if (editing === null) {
        await crearConductor.mutateAsync({
          tipoDocumento,
          numeroDocumento: numeroDocumento.trim(),
          nombres: nombres.trim(),
          apellidos: apellidos.trim(),
          telefono: telefono.trim(),
          numeroLicencia: numeroLicencia.trim().toUpperCase(),
          categoriaLicencia,
          fechaVencimientoLicencia: fechaVencimiento,
        });
        setNotice({
          message: 'Conductor registrado correctamente.',
          tone: 'success',
        });
      } else {
        const nextNombres = nombres.trim();
        const nextApellidos = apellidos.trim();
        const nextLicencia = numeroLicencia.trim().toUpperCase();
        const updated = await actualizarConductor.mutateAsync({
          idConductor: editing.idConductor,
          body: {
            tipoDocumento,
            numeroDocumento: numeroDocumento.trim(),
            nombres: nextNombres,
            apellidos: nextApellidos,
            telefono: telefono.trim(),
            numeroLicencia: nextLicencia,
            categoriaLicencia,
            fechaVencimientoLicencia: fechaVencimiento,
          },
        });
        setNotice({
          message: `Conductor ${updated.nombres} ${updated.apellidos} actualizado.`,
          tone: 'success',
        });
      }
      setNoticeAction(null);
      setModalOpen(false);
    } catch (error) {
      setFormError(
        classifyOperationError(error, 'No pudimos guardar el conductor.'),
      );
    }
  };

  const editingPendingCount = editing
    ? (pendingByConductor.get(editing.idConductor)?.length ?? 0)
    : 0;

  return (
    <BentoCard className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="inline-flex items-center gap-2 font-display text-lg font-medium">
          <Users
            className="h-4 w-4 text-muted-foreground" strokeWidth={1.5}
            aria-hidden="true"
          />
          <span>Gestión de conductores</span>
        </h2>
        <Button
          type="button"
          size="sm"
          onClick={openCreate}
          className="border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Nuevo conductor</span>
        </Button>
      </div>

      <NoticeBanner
        notice={notice}
        action={noticeAction}
        onClose={() => {
          setNotice(null);
          setNoticeAction(null);
        }}
      />

      {isLoading ? (
        <p className="py-6 text-sm text-muted-foreground">
          Cargando conductores...
        </p>
      ) : isError ? (
        <EmptyState
          icon={AlertTriangle}
          tone="danger"
          title="No pudimos cargar los conductores"
          description="Reintenta consultar los conductores registrados."
          action={{ label: 'Reintentar', onClick: () => void refetch() }}
          className="border-dashed shadow-none"
        />
      ) : conductores.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No hay conductores registrados"
          description="Registra el primer conductor con licencia C2 o C3."
          action={{ label: 'Nuevo conductor', onClick: openCreate }}
          className="border-dashed shadow-none"
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-sm">
            <thead>
              <tr className="border-b border-border/60 text-xs font-medium text-muted-foreground">
                <th className="py-2.5 pr-4">Conductor</th>
                <th className="px-3 py-2.5">Teléfono</th>
                <th className="px-3 py-2.5">Licencia</th>
                <th className="px-3 py-2.5">Viajes asignados</th>
                <th className="px-3 py-2.5">Estado</th>
                <th className="py-2.5 pl-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {conductores.map((c) => {
                const pendingCount =
                  pendingByConductor.get(c.idConductor)?.length ?? 0;
                return (
                  <tr
                    key={c.idConductor}
                    className="border-b border-border/50 transition-colors hover:bg-muted/60"
                  >
                    <td className="py-3 pr-4">
                      <p className="font-display font-semibold">
                        {c.nombres} {c.apellidos}
                      </p>
                      <p className="tabular-nums text-xs text-muted-foreground">
                        {c.tipoDocumento} {c.numeroDocumento}
                      </p>
                    </td>
                    <td className="tabular-nums px-3 py-3 text-muted-foreground">
                      {c.telefono}
                    </td>
                    <td className="tabular-nums px-3 py-3 text-xs text-muted-foreground">
                      <div>
                        {c.numeroLicencia} · {c.categoriaLicencia} · vence{' '}
                        {formatDateFullBogota(c.fechaVencimientoLicencia)}
                      </div>
                      {c.categoriaLicencia === 'C1' && (
                        <div className="text-xs text-warning">
                          Requiere C2 o C3 para conducir buses
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={cn(
                          'tabular-nums inline-flex rounded-sm px-2 py-0.5 text-xs font-medium',
                          pendingCount > 0
                            ? 'bg-warning/12 text-warning'
                            : 'bg-muted text-muted-foreground',
                        )}
                      >
                        {pendingCount > 0
                          ? `${pendingCount} ${pendingCount === 1 ? 'pendiente' : 'pendientes'}`
                          : 'Libre'}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="w-36">
                        <SelectPopover
                          ariaLabel={`Estado de ${c.nombres} ${c.apellidos}`}
                          disabled={busy}
                          value={c.estado}
                          options={ESTADOS_CONDUCTOR_OPTIONS}
                          onChange={(est) => void handleEstadoChange(c, est)}
                          triggerClassName="h-8 px-2.5 text-xs font-medium"
                        />
                      </div>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {pendingCount > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => openReassignModal(c, null)}
                          >
                            <ArrowLeftRight
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Reasignar</span>
                          </Button>
                        )}
                        <button
                          type="button"
                          aria-label={`Editar conductor ${c.nombres} ${c.apellidos}`}
                          title="Editar datos del conductor"
                          onClick={() => openEdit(c)}
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <SimpleModal
        open={modalOpen}
        title={
          editing === null
            ? 'Nuevo conductor'
            : `Editar a ${editing.nombres} ${editing.apellidos}`
        }
        busy={crearConductor.isPending || actualizarConductor.isPending}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          {editing !== null && editingPendingCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-warning/30 bg-warning/10 px-3 py-2 text-xs">
              <span className="text-foreground">
                Tiene{' '}
                <span className="tabular-nums font-medium">
                  {editingPendingCount}{' '}
                  {editingPendingCount === 1
                    ? 'viaje pendiente'
                    : 'viajes pendientes'}
                </span>
                .
              </span>
              <button
                type="button"
                onClick={() => {
                  const target = editing;
                  setModalOpen(false);
                  openReassignModal(target, null);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-sm border border-border bg-background/80 px-2.5 py-1 text-xs font-medium text-foreground hover:bg-background"
              >
                <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                <span>Reasignar viajes</span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="conductor-tipo-doc"
                className="block text-xs font-medium text-muted-foreground"
              >
                Tipo doc.
              </label>
              <SelectPopover
                id="conductor-tipo-doc"
                ariaLabel="Tipo de documento"
                value={tipoDocumento}
                options={TIPOS_DOC_COND_OPTIONS}
                onChange={setTipoDocumento}
                triggerClassName="h-10"
              />
            </div>
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span>Número doc.</span>
              <input
                type="text"
                required
                minLength={5}
                maxLength={20}
                value={numeroDocumento}
                onChange={(e) => setNumeroDocumento(e.target.value)}
                className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span>Nombres</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={nombres}
                onChange={(e) => setNombres(e.target.value)}
                className="h-10 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span>Apellidos</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={apellidos}
                onChange={(e) => setApellidos(e.target.value)}
                className="h-10 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span>Número licencia</span>
              <input
                type="text"
                required
                minLength={5}
                maxLength={30}
                value={numeroLicencia}
                onChange={(e) => setNumeroLicencia(e.target.value)}
                className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              />
            </label>
            <div className="space-y-1">
              <label
                htmlFor="conductor-cat-lic"
                className="block text-xs font-medium text-muted-foreground"
              >
                Categoría
              </label>
              <SelectPopover
                id="conductor-cat-lic"
                ariaLabel="Categoría de licencia"
                value={categoriaLicencia}
                options={CATEGORIAS_LIC_OPTIONS}
                onChange={setCategoriaLicencia}
                triggerClassName="h-10"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span>Teléfono</span>
              <input
                type="text"
                required
                minLength={7}
                maxLength={20}
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                className="tabular-nums h-10 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              />
            </label>
            <div className="space-y-1">
              <label
                htmlFor="conductor-vence-lic"
                className="block text-xs font-medium text-muted-foreground"
              >
                Vence licencia
              </label>
              <DatePickerPopover
                id="conductor-vence-lic"
                ariaLabel="Fecha de vencimiento de licencia"
                value={fechaVencimiento}
                onChange={setFechaVencimiento}
                triggerClassName="h-10 bg-background/60 text-xs"
              />
            </div>
          </div>

          <FormErrorAlert error={formError} />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={busy}
              className="border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
            >
              {busy
                ? 'Guardando...'
                : editing === null
                  ? 'Registrar conductor'
                  : 'Guardar cambios'}
            </Button>
          </div>
        </form>
      </SimpleModal>

      <ReasignarViajesModal
        open={reassignConductor !== null}
        title={
          reassignConductor
            ? `Reasignar viajes de ${reassignConductor.nombres} ${reassignConductor.apellidos}`
            : ''
        }
        resourceLabel="conductor"
        targetStatus={pendingCondStatus}
        viajes={reassignViajes}
        replacementOptions={replacementDriverOptions}
        emptyReplacementsMessage="No hay otros conductores activos disponibles. Registra o activa otro conductor primero."
        busy={asignarConductor.isPending || cambiarEstado.isPending}
        error={reassignError}
        onReassignOne={handleReassignDriverOne}
        onReassignAll={handleReassignDriverAll}
        onClose={() => {
          setReassignConductorId(null);
          setPendingCondStatus(null);
          setReassignError(null);
        }}
      />
    </BentoCard>
  );
}

/* =============================================================== USUARIOS */

const ESTADOS_USUARIO_OPTIONS: readonly SelectOption<EstadoUsuario>[] = [
  { value: 'ACTIVO', label: 'Activo' },
  { value: 'INACTIVO', label: 'Inactivo' },
  { value: 'BLOQUEADO', label: 'Bloqueado' },
];

export function UsuariosAdminTab() {
  const currentUser = useAuthStore((s) => s.user);
  const { data: usuarios = [], isLoading, isError, refetch } =
    useUsuariosAdmin();
  const cambiarEstado = useCambiarEstadoUsuario();

  const [notice, setNotice] = useState<PanelNotice | null>(null);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return usuarios;
    return usuarios.filter((u) => {
      const full =
        `${u.nombres} ${u.apellidos} ${u.correo} ${u.numeroDocumento} ${u.rol}`.toLowerCase();
      return full.includes(q);
    });
  }, [query, usuarios]);

  const handleEstadoChange = async (u: Usuario, estado: EstadoUsuario) => {
    if (cambiarEstado.isPending || u.estado === estado) return;
    setNotice(null);
    try {
      await cambiarEstado.mutateAsync({ idUsuario: u.idUsuario, estado });
      setNotice({
        message: `Cuenta de ${u.nombres} ${u.apellidos} actualizada a ${formatEnumLabel(estado)}.`,
        tone: 'success',
      });
    } catch (error) {
      const parsed = classifyOperationError(
        error,
        'No pudimos cambiar el estado del usuario.',
      );
      setNotice({
        message: parsed.message,
        tone: parsed.isConflict ? 'warning' : 'danger',
      });
    }
  };

  return (
    <BentoCard className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="inline-flex items-center gap-2 font-display text-lg font-medium">
          <UserCheck
            className="h-4 w-4 text-muted-foreground" strokeWidth={1.5}
            aria-hidden="true"
          />
          <span>Gestión de usuarios</span>
        </h2>

        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre, correo o doc."
            aria-label="Buscar usuarios"
            className="h-10 w-full rounded-sm border border-border bg-background/60 pr-3 pl-8 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      </div>

      <NoticeBanner notice={notice} onClose={() => setNotice(null)} />

      {isLoading ? (
        <p className="py-6 text-sm text-muted-foreground">
          Cargando usuarios...
        </p>
      ) : isError ? (
        <EmptyState
          icon={AlertTriangle}
          tone="danger"
          title="No pudimos cargar los usuarios"
          description="Reintenta consultar las cuentas registradas."
          action={{ label: 'Reintentar', onClick: () => void refetch() }}
          className="border-dashed shadow-none"
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={UserCheck}
          title={
            query.trim()
              ? 'Sin resultados para tu búsqueda'
              : 'No hay usuarios registrados'
          }
          description={
            query.trim()
              ? 'Prueba con otro nombre, correo o documento.'
              : 'Las cuentas que se registren en la plataforma aparecerán aquí.'
          }
          className="border-dashed shadow-none"
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead>
              <tr className="border-b border-border/60 text-xs font-medium text-muted-foreground">
                <th className="py-2.5 pr-4">Usuario</th>
                <th className="px-3 py-2.5">Documento</th>
                <th className="px-3 py-2.5">Teléfono</th>
                <th className="px-3 py-2.5">Rol</th>
                <th className="py-2.5 pl-3 text-right">Estado</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((u) => {
                const isSelf = currentUser?.idUsuario === u.idUsuario;
                return (
                  <tr
                    key={u.idUsuario}
                    className="border-b border-border/50 transition-colors hover:bg-muted/60"
                  >
                    <td className="py-3 pr-4">
                      <p className="font-display font-semibold">
                        {u.nombres} {u.apellidos}{' '}
                        {isSelf && (
                          <span className="text-xs font-normal text-muted-foreground">
                            (Tu cuenta)
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">{u.correo}</p>
                    </td>
                    <td className="tabular-nums px-3 py-3 text-xs text-muted-foreground">
                      {u.tipoDocumento} {u.numeroDocumento}
                    </td>
                    <td className="tabular-nums px-3 py-3 text-muted-foreground">
                      {u.telefono}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={cn(
                          'inline-flex rounded-sm px-2 py-0.5 text-xs font-medium',
                          u.rol === 'ADMINISTRADOR'
                            ? 'bg-warning/12 text-warning'
                            : 'bg-primary/10 text-primary dark:bg-secondary/12 dark:text-secondary',
                        )}
                      >
                        {formatEnumLabel(u.rol)}
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <div className="ml-auto w-36">
                        <SelectPopover
                          ariaLabel={`Estado de ${u.nombres} ${u.apellidos}`}
                          disabled={
                            cambiarEstado.isPending ||
                            isSelf ||
                            u.rol === 'ADMINISTRADOR'
                          }
                          value={u.estado}
                          options={ESTADOS_USUARIO_OPTIONS}
                          onChange={(est) => void handleEstadoChange(u, est)}
                          triggerClassName="h-8 px-2.5 text-xs font-medium"
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </BentoCard>
  );
}
