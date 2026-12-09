import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const variants: Record<Variant, string> = {
  primary: 'bg-primary text-primary-foreground shadow-soft active:opacity-90',
  secondary: 'bg-secondary text-secondary-foreground border border-border active:bg-muted',
  ghost: 'bg-transparent text-muted-foreground active:bg-secondary',
  danger: 'bg-destructive/10 text-destructive border border-destructive/20 active:bg-destructive/15',
};

interface AppButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  block?: boolean;
  children: ReactNode;
}

/** 应用内主交互按钮：主/次/文字，最小高度 44px。 */
export function AppButton({
  variant = 'primary',
  block = false,
  className,
  type = 'button',
  children,
  ...props
}: AppButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-semibold transition-opacity disabled:pointer-events-none disabled:opacity-40',
        variants[variant],
        block && 'w-full',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
