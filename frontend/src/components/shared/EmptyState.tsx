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
  default: 'border-border bg-muted text-muted-foreground',
  warning: 'border-warning/25 bg-warning/10 text-warning',
  danger: 'border-destructive/25 bg-destructive/10 text-destructive',
};

const TONE_EYEBROW_STYLES: Record<
  NonNullable<EmptyStateProps['tone']>,
  string
> = {
  default: 'text-muted-foreground',
  warning: 'text-warning',
  danger: 'text-destructive',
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
            'flex h-11 w-11 items-center justify-center rounded-md border',
            TONE_ICON_STYLES[tone],
          )}
        >
          <Icon className="h-[18px] w-[18px]" strokeWidth={1.5} aria-hidden="true" />
        </span>
      )}

      <div className="max-w-md space-y-2">
        {eyebrow && (
          <p
            className={cn(
              'text-xs font-medium',
              TONE_EYEBROW_STYLES[tone],
            )}
          >
            {eyebrow}
          </p>
        )}
        <h2 className="font-display text-xl font-medium text-foreground sm:text-2xl">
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
