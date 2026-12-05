import { type FormEvent, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';

import { apiClient } from '@/api';
import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';

function validateNewPassword(password: string): string | null {
  if (!password.trim() || password.length < 8 || password.length > 128) {
    return 'La contraseña debe tener entre 8 y 128 caracteres.';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'La contraseña debe incluir al menos una letra y un número.';
  }
  return null;
}

export function Restablecer() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token')?.trim() ?? '';
  const tokenValido = token.length >= 20;

  const [nuevaContrasena, setNuevaContrasena] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const pwdError = validateNewPassword(nuevaContrasena);
    if (pwdError) {
      setErrorMsg(pwdError);
      return;
    }
    if (nuevaContrasena !== confirmar) {
      setErrorMsg('Las contraseñas no coinciden.');
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const { error, response } = await apiClient.POST(
        '/api/v1/auth/restablecer',
        { body: { token, nuevaContrasena } },
      );
      if (error !== undefined || !response.ok) {
        const rawDetail =
          typeof error === 'object' && error !== null && 'detail' in error
            ? (error as { detail?: unknown }).detail
            : undefined;
        const detail =
          typeof rawDetail === 'string'
            ? rawDetail
            : 'No pudimos actualizar tu contraseña. Verifica el enlace.';
        setErrorMsg(detail);
        return;
      }
      setDone(true);
    } catch {
      setErrorMsg('Error de conexión al intentar restablecer la contraseña.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-4 sm:py-10">
      <BentoCard className="space-y-6 p-6 sm:p-8">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Recuperación de acceso</span>
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Restablecer contraseña
          </h1>
          <p className="text-sm text-muted-foreground">
            Define una nueva contraseña para tu cuenta de Viajando ya.
          </p>
        </div>

        {!tokenValido ? (
          <div className="space-y-4">
            <p
              role="alert"
              className="rounded-sm border border-destructive/35 bg-destructive/10 p-3 text-sm text-destructive"
            >
              El enlace de recuperación es inválido o está incompleto. Solicita
              uno nuevo desde el inicio de sesión.
            </p>
            <Link to="/login" className="block">
              <Button variant="outline" className="w-full">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Volver a iniciar sesión</span>
              </Button>
            </Link>
          </div>
        ) : done ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-sm border border-primary/35 bg-primary/10 p-4 text-sm text-foreground">
              <CheckCircle2
                className="mt-0.5 h-5 w-5 shrink-0 text-primary dark:text-secondary"
                aria-hidden="true"
              />
              <p>
                Tu contraseña se actualizó correctamente. Ya puedes ingresar con
                tus nuevas credenciales.
              </p>
            </div>
            <Link to="/login" className="block">
              <Button className="w-full border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]">
                <span>Ir a iniciar sesión</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <label
              htmlFor="reset-password"
              className="block space-y-1 text-xs font-medium text-muted-foreground"
            >
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Nueva contraseña
              </span>
              <div className="relative flex items-center">
                <input
                  id="reset-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  maxLength={128}
                  value={nuevaContrasena}
                  onChange={(e) => setNuevaContrasena(e.target.value)}
                  placeholder="Mínimo 8 caracteres, letra y número"
                  className="h-10 w-full rounded-sm border border-border bg-background/60 pr-10 pl-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword
                      ? 'Ocultar contraseña'
                      : 'Mostrar contraseña'
                  }
                  className="absolute right-2 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </label>

            <label
              htmlFor="reset-confirm"
              className="block space-y-1 text-xs font-medium text-muted-foreground"
            >
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Confirmar contraseña
              </span>
              <input
                id="reset-confirm"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                maxLength={128}
                value={confirmar}
                onChange={(e) => setConfirmar(e.target.value)}
                placeholder="Repite la nueva contraseña"
                className="h-10 w-full rounded-sm border border-border bg-background/60 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>

            {errorMsg && (
              <p
                role="alert"
                className="text-xs font-medium text-rose-700 dark:text-rose-300"
              >
                {errorMsg}
              </p>
            )}

            <Button
              type="submit"
              size="lg"
              disabled={submitting}
              className="w-full border-transparent bg-[#9B7240] text-white hover:bg-[#856033] dark:bg-[#C5A880] dark:text-[#182226] dark:hover:bg-[#D4B996]"
            >
              <span>
                {submitting ? 'Actualizando...' : 'Guardar nueva contraseña'}
              </span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </form>
        )}
      </BentoCard>
    </div>
  );
}
