import { BentoCard } from '@/components/ui/bento-card';

// TODO (Fase 3): implementar mapa de sillas en tiempo real vía WebSockets.
export function Asientos() {
  return (
    <BentoCard className="space-y-2 p-8">
      <h1 className="font-display text-2xl font-semibold">
        Selección de asientos
      </h1>
      <p className="text-sm text-muted-foreground">
        TODO (Fase 3): implementar mapa interactivo de sillas y bloqueo WS.
      </p>
    </BentoCard>
  );
}
