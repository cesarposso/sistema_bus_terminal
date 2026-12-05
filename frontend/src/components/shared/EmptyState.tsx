import type { LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

import { BentoCard } from '@/components/ui/bento-card';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface EmptyStateAction {
  label: string;
  to?: string;
  onClick?: () => void;
}

export interface EmptyStateProps {
  icon?: LucideIcon;
  eyebrow?: string;
  title: string;
  description: string;
  action?: EmptyStateAction;
  secondaryAction?: EmptyStateAction;
  tone?: 'default' | 'warning' | 'danger';
  className?: string;
}

const TONE_ICON_STYLES: Record<NonNullable<EmptyStateProps['tone']>, string> = {
  default:
    'border-[#84A98C]/35 bg-[#354F52]/15 text-[#354F52] dark:bg-[#84A98C]/15 dark:text-[#84A98C]',
  warning:
    'border-[#C5A880]/40 bg-[#C5A880]/15 text-[#856033] dark:text-[#C5A880]',
  danger: 'border-destructive/35 bg-destructive/12 text-destructive',
};

const TONE_EYEBROW_STYLES: Record<
  NonNullable<EmptyStateProps['tone']>,
  string
> = {
  default:
    'border-[#84A98C]/30 bg-[#84A98C]/12 text-[#354F52] dark:text-[#CAD2C5]',
  warning:
    'border-[#C5A880]/35 bg-[#C5A880]/15 text-[#856033] dark:text-[#C5A880]',
  danger: 'border-destructive/30 bg-destructive/10 text-destructive',
};

function ActionControl({
  action,
  variant,
}: {
  action: EmptyStateAction;
  variant: 'default' | 'outline';
}) {
  if (action.to) {
    return (
      <Link to={action.to}>
        <Button variant={variant}>{action.label}</Button>
      </Link>
    );
  }
  return (
    <Button type="button" variant={variant} onClick={action.onClick}>
      {action.label}
    </Button>
  );
}

export function EmptyState({
  icon: Icon,
  eyebrow,
  title,
  description,
  action,
  secondaryAction,
  tone = 'default',
  className,
}: EmptyStateProps) {
  return (
    <BentoCard
      className={cn(
        'flex flex-col items-center justify-center gap-5 px-6 py-10 text-center sm:px-10 sm:py-12',
        className,
      )}
    >
      {Icon && (
        <span
          className={cn(
            'flex h-12 w-12 items-center justify-center rounded-2xl border',
            TONE_ICON_STYLES[tone],
          )}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
      )}

      <div className="max-w-md space-y-2">
        {eyebrow && (
          <span
            className={cn(
              'inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-medium tracking-[0.08em] uppercase',
              TONE_EYEBROW_STYLES[tone],
            )}
          >
            {eyebrow}
          </span>
        )}
        <h2 className="font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
          {title}
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>

      {(action || secondaryAction) && (
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          {action && <ActionControl action={action} variant="default" />}
          {secondaryAction && (
            <ActionControl action={secondaryAction} variant="outline" />
          )}
        </div>
      )}
    </BentoCard>
  );
}
