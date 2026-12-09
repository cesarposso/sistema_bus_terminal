import type { HTMLAttributes } from 'react';

import { cn } from '@/lib/utils';

export type BentoCardProps = HTMLAttributes<HTMLDivElement>;

export function BentoCard({ className, ...props }: BentoCardProps) {
  return (
    <div
      className={cn(
        'rounded-[var(--radius-bento)] border border-border bg-card text-card-foreground shadow-[var(--shadow-bento)]',
        className,
      )}
      {...props}
    />
  );
}
