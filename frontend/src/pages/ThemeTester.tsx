import {
  ArrowLeftRight,
  ArrowRight,
  Calendar,
  Clock,
  MapPin,
  ShieldCheck,
  Sparkles,
  Users,
  Wifi,
} from 'lucide-react';

interface PaletteSpec {
  id: string;
  name: string;
  subtitle: string;
  swatches: { label: string; hex: string; bgClass: string }[];
  pageBg: string;
  cardBg: string;
  darkSurface: string;
  textMain: string;
  headerBar: string;
  ctaBtn: string;
  outlineBtn: string;
  accentBadge: string;
  filterActive: string;
  seatSelected: string;
  seatAvailable: string;
}

const PALETTES: PaletteSpec[] = [
  {
    id: 'confianza',
    name: 'Opción 1 · Confianza',
    subtitle: 'Azul marino institucional (#0F3D5E) con acento coral (#FF6B35) y selección celeste (#0284C7)',
    swatches: [
      { label: 'Fondo', hex: '#F4F7FA', bgClass: 'bg-[#F4F7FA]' },
      { label: 'Tarjeta', hex: '#FFFFFF', bgClass: 'bg-[#FFFFFF]' },
      { label: 'Texto', hex: '#1E293B', bgClass: 'bg-[#1E293B]' },
      { label: 'Barra', hex: '#0F3D5E', bgClass: 'bg-[#0F3D5E]' },
      { label: 'Botón/Acento', hex: '#FF6B35', bgClass: 'bg-[#FF6B35]' },
      { label: 'Seleccionada', hex: '#0284C7', bgClass: 'bg-[#0284C7]' },
      { label: 'Disponible', hex: '#E2E8F0', bgClass: 'bg-[#E2E8F0]' },
    ],
    pageBg: 'bg-[#F4F7FA]',
    cardBg: 'bg-[#FFFFFF]',
    darkSurface: 'bg-[#0F3D5E] text-white',
    textMain: 'text-[#1E293B]',
    headerBar: 'bg-[#0F3D5E] text-white',
    ctaBtn: 'bg-[#FF6B35] text-white hover:opacity-90',
    outlineBtn: 'border-[#0F3D5E]/25 text-[#0F3D5E] hover:bg-[#0F3D5E]/5',
    accentBadge: 'bg-[#FF6B35]/15 text-[#FF6B35]',
    filterActive: 'bg-[#0F3D5E] text-white border-[#0F3D5E]',
    seatSelected: 'bg-[#0284C7] text-white border-[#0284C7]',
    seatAvailable: 'bg-[#E2E8F0] text-[#1E293B] border-[#CBD5E1]',
  },
  {
    id: 'energia',
    name: 'Opción 2 · Energía',
    subtitle: 'Marfil cálido (#FAF9F6) con verde bosque (#1B6B5A) y acento ámbar (#F59E0B)',
    swatches: [
      { label: 'Fondo', hex: '#FAF9F6', bgClass: 'bg-[#FAF9F6]' },
      { label: 'Tarjeta', hex: '#FFFFFF', bgClass: 'bg-[#FFFFFF]' },
      { label: 'Texto', hex: '#475569', bgClass: 'bg-[#475569]' },
      { label: 'Barra', hex: '#1B6B5A', bgClass: 'bg-[#1B6B5A]' },
      { label: 'Botón/Acento', hex: '#F59E0B', bgClass: 'bg-[#F59E0B]' },
      { label: 'Disponible', hex: '#E2E8F0', bgClass: 'bg-[#E2E8F0]' },
    ],
    pageBg: 'bg-[#FAF9F6]',
    cardBg: 'bg-[#FFFFFF]',
    darkSurface: 'bg-[#1B6B5A] text-white',
    textMain: 'text-[#475569]',
    headerBar: 'bg-[#1B6B5A] text-white',
    ctaBtn: 'bg-[#F59E0B] text-[#1E293B] hover:opacity-90',
    outlineBtn: 'border-[#1B6B5A]/30 text-[#1B6B5A] hover:bg-[#1B6B5A]/5',
    accentBadge: 'bg-[#F59E0B]/20 text-[#92400E]',
    filterActive: 'bg-[#1B6B5A] text-white border-[#1B6B5A]',
    seatSelected: 'bg-[#F59E0B] text-[#1E293B] border-[#F59E0B]',
    seatAvailable: 'bg-[#E2E8F0] text-[#475569] border-[#CBD5E1]',
  },
  {
    id: 'ejecutiva',
    name: 'Opción 3 · Premium / Ejecutiva',
    subtitle: 'Pizarra clara (#F1F5F9) con azul medianoche (#1A1F36) y dorado ejecutivo (#D4A373)',
    swatches: [
      { label: 'Fondo', hex: '#F1F5F9', bgClass: 'bg-[#F1F5F9]' },
      { label: 'Tarjeta', hex: '#FFFFFF', bgClass: 'bg-[#FFFFFF]' },
      { label: 'Oscuro/Barra', hex: '#1A1F36', bgClass: 'bg-[#1A1F36]' },
      { label: 'Texto', hex: '#111827', bgClass: 'bg-[#111827]' },
      { label: 'Botón/Acento', hex: '#D4A373', bgClass: 'bg-[#D4A373]' },
      { label: 'Disponible', hex: '#E2E8F0', bgClass: 'bg-[#E2E8F0]' },
    ],
    pageBg: 'bg-[#F1F5F9]',
    cardBg: 'bg-[#FFFFFF]',
    darkSurface: 'bg-[#1A1F36] text-white',
    textMain: 'text-[#111827]',
    headerBar: 'bg-[#1A1F36] text-white',
    ctaBtn: 'bg-[#D4A373] text-[#111827] hover:opacity-90',
    outlineBtn: 'border-[#1A1F36]/25 text-[#1A1F36] hover:bg-[#1A1F36]/5',
    accentBadge: 'bg-[#D4A373]/25 text-[#1A1F36]',
    filterActive: 'bg-[#1A1F36] text-white border-[#1A1F36]',
    seatSelected: 'bg-[#D4A373] text-[#111827] border-[#D4A373]',
    seatAvailable: 'bg-[#E2E8F0] text-[#111827] border-[#CBD5E1]',
  },
];

const MOCK_ROUTES = [
  {
    clase: 'VIP Diamante',
    bus: 'TRP-402',
    cupos: '4 sillas libres',
    origen: 'Bogotá Salitre',
    destino: 'Medellín Norte',
    salida: '08:30 PM',
    llegada: '04:45 AM',
    duracion: '8h 15m',
    amenidades: 'Reclinación 160° · Wi-Fi Starlink · Sala VIP',
    precio: '$95.000 COP',
    vipDarkInExecutive: true,
  },
  {
    clase: 'Preferencial',
    bus: 'TRP-218',
    cupos: '18 sillas libres',
    origen: 'Cúcuta',
    destino: 'Bucaramanga',
    salida: '10:00 AM',
    llegada: '03:00 PM',
    duracion: '5h 00m',
    amenidades: 'USB-C 65W · Climatización Bio · Embarque QR',
    precio: '$65.000 COP',
    vipDarkInExecutive: false,
  },
] as const;

const MOCK_ROWS = [
  [1, 2, null, 3, 4],
  [5, 6, null, 7, 8],
  [9, 10, null, 11, 12],
  [13, 14, null, 15, 16],
  [17, 18, null, 19, 20],
  [21, 22, null, 23, 24],
] as const;

const SELECTED_DEMO = new Set([7, 8]);
const OCCUPIED_DEMO = new Set([3, 4, 11, 15, 18]);

export function ThemeTester() {
  return (
    <div className="space-y-16">
      <header className="space-y-2">
        <h1 className="font-display text-3xl font-semibold">
          Comparador de Paletas — Inicio, Buscar Rutas y Asientos
        </h1>
        <p className="text-sm text-muted-foreground">
          Vista estática aislada (`/theme-test`). Cada bloque muestra cómo luce la misma aplicación en las 3 pantallas clave con esa paleta.
        </p>
      </header>

      {PALETTES.map((palette) => (
        <section
          key={palette.id}
          aria-labelledby={`heading-${palette.id}`}
          className={`overflow-hidden rounded-[28px] border border-black/10 shadow-xl ${palette.pageBg} ${palette.textMain}`}
        >
          {/* Barra maestra de la paleta */}
          <div
            className={`flex flex-wrap items-center justify-between gap-4 px-6 py-5 sm:px-8 ${palette.headerBar}`}
          >
            <div>
              <h2
                id={`heading-${palette.id}`}
                className="font-display text-xl font-semibold"
              >
                {palette.name}
              </h2>
              <p className="text-xs opacity-80">{palette.subtitle}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {palette.swatches.map((swatch) => (
                <span
                  key={swatch.label}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium tabular-nums"
                >
                  <span
                    className={`h-3 w-3 rounded-full border border-white/40 ${swatch.bgClass}`}
                  />
                  <span>{swatch.label}:</span>
                  <span className="opacity-90">{swatch.hex}</span>
                </span>
              ))}
            </div>
          </div>

          <div className="space-y-10 p-6 sm:p-8">
            {/* =========================================================
                1. EJEMPLO: PÁGINA PRINCIPAL (HOME)
               ========================================================= */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold tracking-[0.16em] uppercase opacity-65">
                  1 · Página Principal (Landing & Buscador Rápido)
                </h3>
              </div>

              <div className="overflow-hidden rounded-2xl border border-black/10 shadow-sm">
                {/* Navbar + Hero en el color de encabezado/barra */}
                <div className={`p-6 sm:p-8 ${palette.darkSurface}`}>
                  <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-white/15 pb-4">
                    <span className="font-display text-base font-bold tracking-tight">
                      Viajando ya
                    </span>
                    <div className="flex items-center gap-5 text-xs opacity-85">
                      <span className="font-semibold underline underline-offset-4">
                        Inicio
                      </span>
                      <span>Rutas</span>
                      <span>Salas VIP</span>
                      <span>Mis Tiquetes</span>
                    </div>
                    <button
                      type="button"
                      className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-opacity ${palette.ctaBtn}`}
                    >
                      Iniciar sesión
                    </button>
                  </div>

                  <div className="max-w-2xl space-y-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold tracking-wide uppercase">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      Transporte Boutique Intermunicipal
                    </span>
                    <h4 className="font-display text-2xl font-semibold leading-tight sm:text-4xl">
                      Viaja en primera clase por las rutas de Colombia.
                    </h4>
                    <p className="text-sm opacity-80">
                      Cabinas reclinables 160°, salas de espera ejecutivas y embarque digital sin filas.
                    </p>
                  </div>
                </div>

                {/* Buscador rápido + Tarjetas destacadas sobre fondo de tarjeta/página */}
                <div className={`space-y-6 p-6 sm:p-8 ${palette.cardBg}`}>
                  <div
                    className={`grid gap-3 rounded-2xl border border-black/10 p-3 sm:grid-cols-[1fr_auto_1fr_1fr_auto] sm:items-center ${palette.pageBg}`}
                  >
                    <div className={`rounded-xl px-3.5 py-2.5 ${palette.cardBg}`}>
                      <span className="block text-[10px] font-semibold uppercase opacity-60">
                        Origen
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold">
                        <MapPin className="h-3.5 w-3.5 opacity-65" aria-hidden="true" />
                        Bogotá Salitre
                      </span>
                    </div>

                    <div className="hidden justify-center sm:flex">
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-full border bg-white/80 ${palette.outlineBtn}`}
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </div>

                    <div className={`rounded-xl px-3.5 py-2.5 ${palette.cardBg}`}>
                      <span className="block text-[10px] font-semibold uppercase opacity-60">
                        Destino
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold">
                        <MapPin className="h-3.5 w-3.5 opacity-65" aria-hidden="true" />
                        Medellín Norte
                      </span>
                    </div>

                    <div className={`rounded-xl px-3.5 py-2.5 ${palette.cardBg}`}>
                      <span className="block text-[10px] font-semibold uppercase opacity-60">
                        Salida · Pasajeros
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold tabular-nums">
                        <Calendar className="h-3.5 w-3.5 opacity-65" aria-hidden="true" />
                        Hoy · 2 adultos
                      </span>
                    </div>

                    <button
                      type="button"
                      className={`flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-opacity ${palette.ctaBtn}`}
                    >
                      <span>Buscar</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Mini Bento de servicios */}
                  <div className="grid gap-4 sm:grid-cols-3">
                    {[
                      {
                        icon: Sparkles,
                        title: 'Cabinas Privadas 160°',
                        desc: 'Descanso nocturno con cortina acústica individual.',
                      },
                      {
                        icon: Wifi,
                        title: 'Conectividad Starlink',
                        desc: 'Internet de alta velocidad y puertos USB-C de 65W.',
                      },
                      {
                        icon: ShieldCheck,
                        title: 'Monitoreo GPS 24/7',
                        desc: 'Doble conductor certificado y seguimiento en vivo.',
                      },
                    ].map((feature) => (
                      <div
                        key={feature.title}
                        className={`rounded-xl border border-black/8 p-4 ${palette.pageBg}`}
                      >
                        <span
                          className={`mb-2.5 inline-flex h-8 w-8 items-center justify-center rounded-lg ${palette.accentBadge}`}
                        >
                          <feature.icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <p className="font-display text-sm font-semibold">
                          {feature.title}
                        </p>
                        <p className="mt-1 text-xs opacity-75">{feature.desc}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* =========================================================
                2. EJEMPLO: PÁGINA BUSCAR RUTAS (/buscar)
               ========================================================= */}
            <div className="space-y-4">
              <h3 className="text-xs font-bold tracking-[0.16em] uppercase opacity-65">
                2 · Página Buscar Rutas (`/buscar`)
              </h3>

              <div className="space-y-3">
                {/* Barra de filtros */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                    <span
                      className={`rounded-full border px-3.5 py-1.5 font-semibold ${palette.filterActive}`}
                    >
                      Todos (12 salidas)
                    </span>
                    <span
                      className={`rounded-full border border-black/12 px-3.5 py-1.5 ${palette.cardBg}`}
                    >
                      Mañana (05–11h)
                    </span>
                    <span
                      className={`rounded-full border border-black/12 px-3.5 py-1.5 ${palette.cardBg}`}
                    >
                      Noche VIP (18–23h)
                    </span>
                  </div>
                  <span className="flex items-center gap-1.5 text-xs font-medium opacity-75">
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />2 pasajeros · Ordenado por hora
                  </span>
                </div>

                {/* Lista de viajes */}
                {MOCK_ROUTES.map((ruta) => {
                  const useExecutiveDarkCard =
                    palette.id === 'ejecutiva' && ruta.vipDarkInExecutive;

                  return (
                    <div
                      key={ruta.bus}
                      className={`grid gap-4 rounded-2xl border border-black/10 p-5 shadow-sm md:grid-cols-[1.35fr_1fr_auto] md:items-center ${
                        useExecutiveDarkCard
                          ? 'bg-[#1A1F36] text-white'
                          : palette.cardBg
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              useExecutiveDarkCard
                                ? 'bg-[#D4A373] text-[#111827]'
                                : palette.accentBadge
                            }`}
                          >
                            {ruta.clase}
                          </span>
                          <span className="text-xs tabular-nums opacity-70">
                            Bus {ruta.bus}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-medium tabular-nums ${
                              useExecutiveDarkCard
                                ? 'bg-white/10 text-white'
                                : palette.pageBg
                            }`}
                          >
                            {ruta.cupos}
                          </span>
                        </div>
                        <p className="font-display text-lg font-semibold">
                          {ruta.origen} → {ruta.destino}
                        </p>
                        <p className="text-xs opacity-75">{ruta.amenidades}</p>
                      </div>

                      <div className="flex items-center gap-4 border-y border-current/10 py-3 md:border-y-0 md:border-x md:px-6 md:py-0">
                        <div>
                          <p className="font-display text-lg font-semibold tabular-nums">
                            {ruta.salida}
                          </p>
                          <p className="text-xs opacity-70">{ruta.origen}</p>
                        </div>
                        <div className="flex flex-1 flex-col items-center gap-1 text-xs opacity-75">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {ruta.duracion}
                          </span>
                          <span className="h-px w-full bg-current/20" />
                        </div>
                        <div className="text-right">
                          <p className="font-display text-lg font-semibold tabular-nums">
                            {ruta.llegada}
                          </p>
                          <p className="text-xs opacity-70">{ruta.destino}</p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-4 md:flex-col md:items-end">
                        <div className="md:text-right">
                          <p className="font-display text-xl font-bold tabular-nums">
                            {ruta.precio}
                          </p>
                          <p className="text-xs opacity-70">Tarifa por pasajero</p>
                        </div>
                        <button
                          type="button"
                          className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl px-4 text-xs font-semibold transition-opacity ${palette.ctaBtn}`}
                        >
                          <span>Seleccionar silla</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* =========================================================
                3. EJEMPLO: SELECCIÓN DE ASIENTOS (/asientos)
               ========================================================= */}
            <div className="space-y-4">
              <h3 className="text-xs font-bold tracking-[0.16em] uppercase opacity-65">
                3 · Selección de Asientos (`/asientos`)
              </h3>

              <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
                {/* Cuadrícula de asientos */}
                <div
                  className={`rounded-2xl border border-black/8 p-5 shadow-sm sm:p-6 ${palette.cardBg}`}
                >
                  <div className="mb-5 flex items-center justify-between border-b border-black/10 pb-3">
                    <span className="text-xs font-semibold tracking-[0.12em] uppercase opacity-75">
                      Cabina del Conductor
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${palette.accentBadge}`}
                    >
                      VIP Diamante
                    </span>
                  </div>

                  <div className="mx-auto max-w-xs space-y-2.5">
                    {MOCK_ROWS.map((row, rowIdx) => (
                      <div
                        key={rowIdx}
                        className="grid grid-cols-[1fr_1fr_24px_1fr_1fr] gap-2.5"
                      >
                        {row.map((seat, colIdx) => {
                          if (seat === null) {
                            return <div key={`aisle-${rowIdx}-${colIdx}`} />;
                          }

                          const isSelected = SELECTED_DEMO.has(seat);
                          const isOccupied = OCCUPIED_DEMO.has(seat);

                          return (
                            <div
                              key={seat}
                              className={`flex h-10 items-center justify-center rounded-lg border text-xs font-semibold tabular-nums ${
                                isSelected
                                  ? palette.seatSelected
                                  : isOccupied
                                    ? 'border-slate-200 bg-slate-100 text-slate-400 line-through'
                                    : palette.seatAvailable
                              }`}
                            >
                              {seat}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-center gap-5 border-t border-black/10 pt-4 text-xs">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={`h-3.5 w-3.5 rounded border ${palette.seatAvailable}`}
                      />
                      Disponible
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={`h-3.5 w-3.5 rounded border ${palette.seatSelected}`}
                      />
                      Seleccionada
                    </span>
                    <span className="inline-flex items-center gap-1.5 opacity-70">
                      <span className="h-3.5 w-3.5 rounded border border-slate-200 bg-slate-100" />
                      Ocupada
                    </span>
                  </div>
                </div>

                {/* Resumen de compra */}
                <div
                  className={`space-y-4 rounded-2xl border border-black/8 p-6 shadow-sm ${palette.cardBg}`}
                >
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold tracking-[0.14em] uppercase opacity-65">
                      Resumen del viaje
                    </span>
                    <p className="font-display text-lg font-semibold tabular-nums">
                      10:00 AM → 03:00 PM
                    </p>
                    <p className="text-sm opacity-80">Cúcuta a Bucaramanga</p>
                  </div>

                  <div className="space-y-2 border-t border-black/10 pt-4">
                    <p className="text-sm font-medium tabular-nums">
                      2 / 5 sillas seleccionadas
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold tabular-nums ${palette.accentBadge}`}
                      >
                        Asiento 7
                      </span>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold tabular-nums ${palette.accentBadge}`}
                      >
                        Asiento 8
                      </span>
                    </div>
                  </div>

                  <dl className="space-y-1 border-t border-black/10 pt-4 text-sm">
                    <div className="flex justify-between opacity-75">
                      <dt>Precio por silla</dt>
                      <dd className="tabular-nums">$65.000 COP</dd>
                    </div>
                    <div className="flex items-baseline justify-between pt-1">
                      <dt className="font-medium">Total a pagar</dt>
                      <dd className="font-display text-2xl font-bold tabular-nums">
                        $130.000 COP
                      </dd>
                    </div>
                  </dl>

                  <button
                    type="button"
                    className={`flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-opacity ${palette.ctaBtn}`}
                  >
                    <span>Continuar con 2 sillas</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}
