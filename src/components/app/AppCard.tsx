import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface AppCardProps extends HTMLAttributes<HTMLElement> {
  children: ReactNode;
  as?: 'div' | 'section' | 'article';
  padded?: boolean;
}

export function AppCard({ as: Tag = 'section', padded = true, className, children, ...props }: AppCardProps) {
  return (
    <Tag
      className={cn(
        'rounded-2xl border border-border/80 bg-card text-card-foreground shadow-soft',
        padded && 'p-4',
        className,
      )}
      {...props}
    >
      {children}
    </Tag>
  );
}

export function HeroCard({ className, children, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <section
      className={cn(
        'rounded-2xl bg-gradient-to-br from-primary to-[hsl(151_61%_23%)] p-5 text-primary-foreground shadow-soft',
        className,
      )}
      {...props}
    >
      {children}
    </section>
  );
}
