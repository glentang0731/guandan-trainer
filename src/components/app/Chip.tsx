import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Tone = 'default' | 'primary' | 'warn' | 'info' | 'ok';

const tones: Record<Tone, string> = {
  default: 'bg-secondary text-muted-foreground',
  primary: 'bg-accent text-accent-foreground',
  warn: 'bg-warning/15 text-warning-foreground',
  info: 'bg-sky-100 text-sky-800',
  ok: 'bg-ok/10 text-ok-foreground',
};

export function Chip({ tone = 'default', className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return (
    <span className={cn('inline-flex h-7 items-center rounded-full px-2.5 text-xs font-semibold', tones[tone], className)}>
      {children}
    </span>
  );
}
