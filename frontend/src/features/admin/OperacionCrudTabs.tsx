import { type FormEvent, useState } from 'react';
import {
  AlertTriangle,
  Bus,
  Pencil,
  Plus,
  Route,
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
  type RutaRespuesta,
  type TipoDocumento,
} from '@/api';
import { EmptyState } from '@/components/shared/EmptyState';
import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import {
  useActivarRuta,
  useActualizarConductor,
  useBuses,
  useCambiarEstadoBus,
  useCambiarEstadoConductor,
  useCiudades,
  useConductores,
  useCrearBus,
  useCrearConductor,
  useCrearRuta,
  useDesactivarRuta,
  useRutas,
} from '@/hooks/useViajes';
import { cn } from '@/lib/utils';
import {
  classifyOperationError,
  type FormFeedback,
  type PanelNotice,
} from './operationErrors';

function NoticeBanner({
  notice,
  onClose,
}: {
  notice: PanelNotice | null;
  onClose: () => void;
}) {
  if (!notice) return null;
  return (
    <div
      role={notice.tone === 'success' ? 'status' : 'alert'}
      className={cn(
        'flex items-center justify-between gap-3 rounded-sm border px-4 py-2.5 text-xs',
        notice.tone === 'success' &&
          'border-[#84A98C]/40 bg-[#84A98C]/12 text-foreground',
        notice.tone === 'warning' &&
          'border-[#C5A880]/45 bg-[#C5A880]/15 text-[#856033] dark:text-[#C5A880]',
        notice.tone === 'danger' &&
          'border-destructive/40 bg-destructive/10 text-destructive',
      )}
    >
      <span>{notice.message}</span>
      <button
        type="button"
        aria-label="Cerrar aviso"
        onClick={onClose}
        className="cursor-pointer rounded-full p-0.5 hover:bg-foreground/10"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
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
          ? 'border-[#C5A880]/45 bg-[#C5A880]/15 text-[#856033] dark:text-[#C5A880]'
          : 'border-destructive/40 bg-destructive/10 text-destructive',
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
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  busy: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={() => !busy && onClose()}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md"
      >
        <BentoCard className="space-y-4 p-6">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-semibold">{title}</h3>
            <button
              type="button"
              aria-label="Cerrar modal"
              disabled={busy}
              onClick={onClose}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          {children}
        </BentoCard>
      </div>
    </div>,
    document.body,
  );
}

/* ================================================================ RUTAS */

export function RutasAdminTab() {
  const { data: rutas = [], isLoading, isError, refetch } = useRutas(true);
  const { data: ciudades = [] } = useCiudades();
  const crearRuta = useCrearRuta();
  const activarRuta = useActivarRuta();
  const desactivarRuta = useDesactivarRuta();

  const [notice, setNotice] = useState<PanelNotice | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState<FormFeedback | null>(null);
  const [idOrigen, setIdOrigen] = useState('');
  const [idDestino, setIdDestino] = useState('');
  const [distanciaKm, setDistanciaKm] = useState('');
  const [duracionMin, setDuracionMin] = useState('');
  const [precioBase, setPrecioBase] = useState('');

  const busy =
    crearRuta.isPending || activarRuta.isPending || desactivarRuta.isPending;

  const openCreate = () => {
    setIdOrigen(ciudades[0] ? String(ciudades[0].idCiudad) : '');
    setIdDestino(ciudades[1] ? String(ciudades[1].idCiudad) : '');
    setDistanciaKm('400');
    setDuracionMin('480');
    setPrecioBase('95000');
    setFormError(null);
    setModalOpen(true);
  };

  const handleToggleEstado = async (ruta: RutaRespuesta) => {
    if (busy) return;
    setNotice(null);
    try {
      if (ruta.activa) {
        await desactivarRuta.mutateAsync(ruta.idRuta);
        setNotice({
          message: `Ruta ${ruta.ciudadOrigen.nombre} -> ${ruta.ciudadDestino.nombre} desactivada.`,
          tone: 'success',
        });
      } else {
        await activarRuta.mutateAsync(ruta.idRuta);
        setNotice({
          message: `Ruta ${ruta.ciudadOrigen.nombre} -> ${ruta.ciudadDestino.nombre} activada.`,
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
      await crearRuta.mutateAsync({
        idCiudadOrigen: Number(idOrigen),
        idCiudadDestino: Number(idDestino),
        distanciaKm: Number(distanciaKm),
        duracionEstimadaMin: Number(duracionMin),
        precioBase: Number(precioBase),
      });
      setModalOpen(false);
      setNotice({ message: 'Ruta registrada correctamente.', tone: 'success' });
    } catch (error) {
      setFormError(classifyOperationError(error, 'No pudimos crear la ruta.'));
    }
  };

  return (
    <BentoCard className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="inline-flex items-center gap-2 font-display text-lg font-semibold">
          <Route
            className="h-4 w-4 text-primary dark:text-[#84A98C]"
            aria-hidden="true"
          />
          <span>Gestión de rutas</span>
        </h2>
        <Button
          type="button"
          size="sm"
          onClick={openCreate}
          className="border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Nueva Ruta</span>
        </Button>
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
          action={{ label: 'Nueva Ruta', onClick: openCreate }}
          className="border-dashed shadow-none"
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead>
              <tr className="border-b border-border/50 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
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
                  className="border-b border-border/50 hover:bg-white/5"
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
                        'inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                        ruta.activa
                          ? 'bg-[#84A98C]/15 text-[#354F52] dark:text-[#84A98C]'
                          : 'bg-destructive/15 text-destructive',
                      )}
                    >
                      {ruta.activa ? 'ACTIVA' : 'INACTIVA'}
                    </span>
                  </td>
                  <td className="py-3 pl-3 text-right">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void handleToggleEstado(ruta)}
                    >
                      {ruta.activa ? 'Desactivar' : 'Activar'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <SimpleModal
        open={modalOpen}
        title="Nueva Ruta"
        busy={crearRuta.isPending}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span>Ciudad origen</span>
              <select
                required
                value={idOrigen}
                onChange={(e) => setIdOrigen(e.target.value)}
                className="h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              >
                <option value="">Selecciona</option>
                {ciudades.map((c) => (
                  <option key={c.idCiudad} value={c.idCiudad}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span>Ciudad destino</span>
              <select
                required
                value={idDestino}
                onChange={(e) => setIdDestino(e.target.value)}
                className="h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              >
                <option value="">Selecciona</option>
                {ciudades.map((c) => (
                  <option key={c.idCiudad} value={c.idCiudad}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span>Distancia (km)</span>
              <input
                type="number"
                required
                min={1}
                step="0.1"
                value={distanciaKm}
                onChange={(e) => setDistanciaKm(e.target.value)}
                className="tabular-nums h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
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
                className="tabular-nums h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span>Tarifa base</span>
              <input
                type="number"
                required
                min={1000}
                step={500}
                value={precioBase}
                onChange={(e) => setPrecioBase(e.target.value)}
                className="tabular-nums h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              />
            </label>
          </div>
          <FormErrorAlert error={formError} />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={crearRuta.isPending}
              onClick={() => setModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={crearRuta.isPending}
              className="border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
            >
              {crearRuta.isPending ? 'Guardando...' : 'Crear ruta'}
            </Button>
          </div>
        </form>
      </SimpleModal>
    </BentoCard>
  );
}

/* ================================================================= BUSES */

const ESTADOS_BUS: readonly EstadoBus[] = [
  'ACTIVO',
  'EN_MANTENIMIENTO',
  'INACTIVO',
];

export function BusesAdminTab() {
  const { data: buses = [], isLoading, isError, refetch } = useBuses();
  const crearBus = useCrearBus();
  const cambiarEstado = useCambiarEstadoBus();

  const [notice, setNotice] = useState<PanelNotice | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [formError, setFormError] = useState<FormFeedback | null>(null);
  const [placa, setPlaca] = useState('');
  const [numeroInterno, setNumeroInterno] = useState('');
  const [marca, setMarca] = useState('');
  const [modelo, setModelo] = useState('2024');
  const [capacidad, setCapacidad] = useState('40');

  const busy = crearBus.isPending || cambiarEstado.isPending;

  const openCreate = () => {
    setPlaca('');
    setNumeroInterno('');
    setMarca('');
    setModelo('2024');
    setCapacidad('40');
    setFormError(null);
    setModalOpen(true);
  };

  const handleEstadoChange = async (bus: BusRespuesta, estado: EstadoBus) => {
    if (busy || bus.estado === estado) return;
    setNotice(null);
    try {
      await cambiarEstado.mutateAsync({ idBus: bus.idBus, estado });
      setNotice({
        message: `Estado del bus ${bus.placa} actualizado a ${estado}.`,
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
    } catch (error) {
      setFormError(classifyOperationError(error, 'No pudimos registrar el bus.'));
    }
  };

  return (
    <BentoCard className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="inline-flex items-center gap-2 font-display text-lg font-semibold">
          <Bus
            className="h-4 w-4 text-primary dark:text-[#84A98C]"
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
          <span>Nuevo Bus</span>
        </Button>
      </div>

      <NoticeBanner notice={notice} onClose={() => setNotice(null)} />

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
          action={{ label: 'Nuevo Bus', onClick: openCreate }}
          className="border-dashed shadow-none"
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead>
              <tr className="border-b border-border/50 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                <th className="py-2.5 pr-4">Placa y número</th>
                <th className="px-3 py-2.5">Marca / Modelo</th>
                <th className="px-3 py-2.5">Capacidad</th>
                <th className="py-2.5 pl-3 text-right">Estado</th>
              </tr>
            </thead>
            <tbody>
              {buses.map((bus) => (
                <tr
                  key={bus.idBus}
                  className="border-b border-border/50 hover:bg-white/5"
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
                  <td className="py-3 pl-3 text-right">
                    <select
                      aria-label={`Estado del bus ${bus.placa}`}
                      disabled={busy}
                      value={bus.estado}
                      onChange={(e) =>
                        void handleEstadoChange(bus, e.target.value as EstadoBus)
                      }
                      className="h-8 rounded-sm border border-border bg-background/60 px-2 text-xs font-medium text-foreground"
                    >
                      {ESTADOS_BUS.map((est) => (
                        <option key={est} value={est}>
                          {est}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <SimpleModal
        open={modalOpen}
        title="Nuevo Bus"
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
                className="tabular-nums h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground uppercase"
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
                className="tabular-nums h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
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
                className="h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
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
                className="tabular-nums h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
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
                className="tabular-nums h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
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
    </BentoCard>
  );
}

/* ============================================================ CONDUCTORES */

const ESTADOS_CONDUCTOR: readonly EstadoConductor[] = [
  'ACTIVO',
  'SUSPENDIDO',
  'RETIRADO',
];
const TIPOS_DOC_COND: readonly TipoDocumento[] = [
  'CC',
  'CE',
  'PASAPORTE',
  'PPT',
];
const CATEGORIAS_LIC: readonly CategoriaLicencia[] = ['C2', 'C3', 'C1'];

export function ConductoresAdminTab() {
  const { data: conductores = [], isLoading, isError, refetch } =
    useConductores();
  const crearConductor = useCrearConductor();
  const actualizarConductor = useActualizarConductor();
  const cambiarEstado = useCambiarEstadoConductor();

  const [notice, setNotice] = useState<PanelNotice | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ConductorRespuesta | null>(null);
  const [formError, setFormError] = useState<FormFeedback | null>(null);

  const [tipoDocumento, setTipoDocumento] = useState<TipoDocumento>('CC');
  const [numeroDocumento, setNumeroDocumento] = useState('');
  const [nombres, setNombres] = useState('');
  const [apellidos, setApellidos] = useState('');
  const [telefono, setTelefono] = useState('');
  const [numeroLicencia, setNumeroLicencia] = useState('');
  const [categoriaLicencia, setCategoriaLicencia] =
    useState<CategoriaLicencia>('C2');
  const [fechaVencimiento, setFechaVencimiento] = useState('2030-12-31');

  const busy =
    crearConductor.isPending ||
    actualizarConductor.isPending ||
    cambiarEstado.isPending;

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
    setTelefono(c.telefono);
    setFechaVencimiento(c.fechaVencimientoLicencia.slice(0, 10));
    setFormError(null);
    setModalOpen(true);
  };

  const handleEstadoChange = async (
    c: ConductorRespuesta,
    estado: EstadoConductor,
  ) => {
    if (busy || c.estado === estado) return;
    setNotice(null);
    try {
      await cambiarEstado.mutateAsync({
        idConductor: c.idConductor,
        estado,
      });
      setNotice({
        message: `Estado de ${c.nombres} ${c.apellidos} actualizado a ${estado}.`,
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
        await actualizarConductor.mutateAsync({
          idConductor: editing.idConductor,
          body: {
            telefono: telefono.trim(),
            fechaVencimientoLicencia: fechaVencimiento,
          },
        });
        setNotice({
          message: `Conductor ${editing.nombres} ${editing.apellidos} actualizado.`,
          tone: 'success',
        });
      }
      setModalOpen(false);
    } catch (error) {
      setFormError(
        classifyOperationError(error, 'No pudimos guardar el conductor.'),
      );
    }
  };

  return (
    <BentoCard className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="inline-flex items-center gap-2 font-display text-lg font-semibold">
          <Users
            className="h-4 w-4 text-primary dark:text-[#84A98C]"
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
          <span>Nuevo Conductor</span>
        </Button>
      </div>

      <NoticeBanner notice={notice} onClose={() => setNotice(null)} />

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
          action={{ label: 'Nuevo Conductor', onClick: openCreate }}
          className="border-dashed shadow-none"
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[660px] text-left text-sm">
            <thead>
              <tr className="border-b border-border/50 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                <th className="py-2.5 pr-4">Conductor</th>
                <th className="px-3 py-2.5">Teléfono</th>
                <th className="px-3 py-2.5">Licencia</th>
                <th className="px-3 py-2.5">Estado</th>
                <th className="py-2.5 pl-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {conductores.map((c) => (
                <tr
                  key={c.idConductor}
                  className="border-b border-border/50 hover:bg-white/5"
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
                    {c.numeroLicencia} · {c.categoriaLicencia} · vence{' '}
                    {c.fechaVencimientoLicencia.slice(0, 10)}
                  </td>
                  <td className="px-3 py-3">
                    <select
                      aria-label={`Estado de ${c.nombres} ${c.apellidos}`}
                      disabled={busy}
                      value={c.estado}
                      onChange={(e) =>
                        void handleEstadoChange(
                          c,
                          e.target.value as EstadoConductor,
                        )
                      }
                      className="h-8 rounded-sm border border-border bg-background/60 px-2 text-xs font-medium text-foreground"
                    >
                      {ESTADOS_CONDUCTOR.map((est) => (
                        <option key={est} value={est}>
                          {est}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 pl-3 text-right">
                    <button
                      type="button"
                      aria-label={`Editar conductor ${c.nombres} ${c.apellidos}`}
                      onClick={() => openEdit(c)}
                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-white/10 hover:text-foreground"
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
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
          editing === null
            ? 'Nuevo Conductor'
            : `Editar a ${editing.nombres} ${editing.apellidos}`
        }
        busy={crearConductor.isPending || actualizarConductor.isPending}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          {editing === null && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                  <span>Tipo doc.</span>
                  <select
                    value={tipoDocumento}
                    onChange={(e) =>
                      setTipoDocumento(e.target.value as TipoDocumento)
                    }
                    className="h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
                  >
                    {TIPOS_DOC_COND.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                  <span>Número doc.</span>
                  <input
                    type="text"
                    required
                    minLength={5}
                    maxLength={20}
                    value={numeroDocumento}
                    onChange={(e) => setNumeroDocumento(e.target.value)}
                    className="tabular-nums h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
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
                    className="h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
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
                    className="h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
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
                    className="tabular-nums h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground uppercase"
                  />
                </label>
                <label className="block space-y-1 text-xs font-medium text-muted-foreground">
                  <span>Categoría</span>
                  <select
                    value={categoriaLicencia}
                    onChange={(e) =>
                      setCategoriaLicencia(e.target.value as CategoriaLicencia)
                    }
                    className="h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
                  >
                    {CATEGORIAS_LIC.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </>
          )}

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
                className="tabular-nums h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-muted-foreground">
              <span>Vence licencia</span>
              <input
                type="date"
                required
                value={fechaVencimiento}
                onChange={(e) => setFechaVencimiento(e.target.value)}
                className="tabular-nums h-9 w-full rounded-sm border border-border bg-background/60 px-2.5 text-sm text-foreground"
              />
            </label>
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
    </BentoCard>
  );
}
