import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SubHeaderProps {
  title: string;
  meta?: string;
  onClose?: () => void;
  closeLabel?: string;
  progress?: ReactNode;
  className?: string;
}

/** 子页面单层顶栏：关闭 + 标题 + 可选进度。 */
export function SubHeader({ title, meta, onClose, closeLabel = '退出', progress, className }: SubHeaderProps) {
  return (
    <div className={cn('space-y-2', className)}>
      <div className="flex items-start gap-3">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-foreground shadow-soft"
          >
            <X className="h-5 w-5" />
          </button>
        )}
        <div className="min-w-0 flex-1 pt-1">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="truncate text-[15px] font-bold text-foreground">{title}</h2>
            {meta && <span className="shrink-0 text-xs text-muted-foreground">{meta}</span>}
          </div>
          {progress}
        </div>
      </div>
    </div>
  );
}

export function SegmentBars({
  segments,
}: {
  segments: Array<{ key: string; label: string; done: number; total: number; current?: boolean }>;
}) {
  return (
    <div className="mt-2 flex gap-1.5" aria-label="进度">
      {segments.map((segment) => (
        <div key={segment.key} className="min-w-0 flex-1" style={{ flexGrow: Math.max(segment.total, 1) }}>
          <div className="h-1 overflow-hidden rounded-full bg-secondary">
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${segment.total ? (segment.done / segment.total) * 100 : 0}%` }}
            />
          </div>
          <p className={cn('mt-1 truncate text-[11px]', segment.current ? 'font-bold text-primary' : 'text-muted-foreground')}>
            {segment.label} {segment.done}/{segment.total}
          </p>
        </div>
      ))}
    </div>
  );
}
