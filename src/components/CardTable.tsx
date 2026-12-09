import type { Card, GameLevel } from '@/types/guandan';
import { CardView } from './CardView';
import { getLevelBadge } from '@/lib/cardLevel';
import { cn } from '@/lib/utils';

interface CardTableProps {
  cards: Card[];
  level?: GameLevel;
  title?: string;
  subtitle?: string;
  onCardClick?: (idx: number) => void;
  selectedIndices?: number[];
  disabledIndices?: number[]; // 已分配的牌
  handLabels?: Record<number, string>; // idx -> 第几手
  size?: 'sm' | 'md' | 'lg';
  /** wrap=换行平铺；fan=叠成一排（牌桌手牌） */
  layout?: 'wrap' | 'fan';
}

export function CardTable({
  cards,
  level,
  title,
  subtitle,
  onCardClick,
  selectedIndices = [],
  disabledIndices = [],
  handLabels = {},
  size = 'md',
  layout = 'wrap',
}: CardTableProps) {
  const fan = layout === 'fan';
  return (
    <div className="w-full">
      {(title || subtitle) && (
        <div className="mb-3 text-center">
          {title && <h3 className="text-lg font-bold text-white">{title}</h3>}
          {subtitle && <p className="text-sm text-yellow-300">{subtitle}</p>}
        </div>
      )}
      <div className={cn('rounded-xl bg-[#1a472a] p-3 shadow-inner', fan && 'overflow-x-auto')}>
        <div
          className={cn(
            fan ? 'flex min-h-[4.75rem] items-end justify-center px-1' : 'flex flex-wrap justify-center gap-2',
          )}
        >
          {cards.map((card, i) => {
            const selected = selectedIndices.includes(i);
            return (
              <div
                key={card.id ?? `${card.rank}-${card.suit ?? 'j'}-${i}`}
                className={cn(
                  fan && 'relative shrink-0 transition-transform duration-150 motion-reduce:transition-none',
                  fan && i > 0 && '-ml-5',
                  fan && selected && '-translate-y-2',
                )}
                style={fan ? { zIndex: selected ? 40 + i : i + 1 } : undefined}
              >
                <CardView
                  card={card}
                  level={level}
                  size={size}
                  highlight={getLevelBadge(card, level) === 'wild'}
                  selected={selected}
                  disabled={disabledIndices.includes(i)}
                  handLabel={handLabels[i]}
                  onClick={onCardClick ? () => onCardClick(i) : undefined}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
