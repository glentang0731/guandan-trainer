import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** 深绿牌毡区域：放牌面。 */
export function Felt({ label, className, children }: { label?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={cn('rounded-[18px] bg-felt p-3 text-felt-foreground', className)}>
      {label && <div className="mb-2 text-xs font-semibold text-white/75">{label}</div>}
      {children}
    </div>
  );
}
