import { BentoCard } from '@/components/ui/bento-card';

// TODO (Fase 3): implementar flujo de pago y métodos disponibles.
export function Pago() {
  return (
    <BentoCard className="space-y-2 p-8">
      <h1 className="font-display text-2xl font-semibold">Pago</h1>
      <p className="text-sm text-muted-foreground">
        TODO (Fase 3): implementar pasarela y registro de pago.
      </p>
    </BentoCard>
  );
}
