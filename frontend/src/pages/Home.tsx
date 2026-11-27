import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { ScrollFrames } from '@/features/hero-scroll/ScrollFrames';
import { useViajes } from '@/hooks/useViajes';

export function Home() {
  const { data: viajes, isLoading, isError } = useViajes();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Sistema Bus Terminal
          </h1>
          <p className="text-sm text-muted-foreground">
            Esqueleto base con datos de ejemplo en camelCase.
          </p>
        </div>
        <Link to="/buscar">
          <Button variant="outline">Ir a Buscar</Button>
        </Link>
      </div>

      <ScrollFrames />

      <section className="space-y-3">
        <h2 className="text-lg font-medium">Viajes de ejemplo</h2>
        {isLoading && (
          <p className="text-sm text-muted-foreground">Cargando viajes...</p>
        )}
        {isError && (
          <p className="text-sm text-destructive">
            Error cargando viajes de ejemplo.
          </p>
        )}
        {viajes && (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {viajes.map((viaje) => (
              <li
                key={viaje.idViaje}
                className="rounded-lg border border-border bg-card p-4 text-card-foreground"
              >
                <p className="font-medium">
                  {viaje.origen} → {viaje.destino}
                </p>
                <p className="text-xs text-muted-foreground">
                  ID #{viaje.idViaje} · {viaje.estado}
                </p>
                <p className="mt-2 text-sm">
                  ${viaje.precio.toLocaleString('es-CO')}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
