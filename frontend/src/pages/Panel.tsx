import { BentoCard } from '@/components/ui/bento-card';

// TODO (Fase 4): implementar panel operativo con medidores tipo velocímetro.
export function Panel() {
  return (
    <BentoCard className="space-y-2 p-8">
      <h1 className="font-display text-2xl font-semibold">Panel operativo</h1>
      <p className="text-sm text-muted-foreground">
        TODO (Fase 4): implementar métricas de flota encendidas en el dato
        crítico.
      </p>
    </BentoCard>
  );
}
