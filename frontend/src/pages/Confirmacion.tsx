import { BentoCard } from '@/components/ui/bento-card';

// TODO (Fase 3): implementar confirmación y descarga de tiquete.
export function Confirmacion() {
  return (
    <BentoCard className="space-y-2 p-8">
      <h1 className="font-display text-2xl font-semibold">Confirmación</h1>
      <p className="text-sm text-muted-foreground">
        TODO (Fase 3): mostrar resumen y tiquetes emitidos.
      </p>
    </BentoCard>
  );
}
