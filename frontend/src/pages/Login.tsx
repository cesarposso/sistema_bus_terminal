import { BentoCard } from '@/components/ui/bento-card';

// TODO: implementar inicio de sesión.
export function Login() {
  return (
    <BentoCard className="space-y-2 p-8">
      <h1 className="font-display text-2xl font-semibold">Iniciar sesión</h1>
      <p className="text-sm text-muted-foreground">
        TODO: implementar autenticación contra el microservicio de Identidad.
      </p>
    </BentoCard>
  );
}
