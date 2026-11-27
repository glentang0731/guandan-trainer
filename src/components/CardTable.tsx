import type { Card, GameLevel } from '@/types/guandan';
import { CardView } from './CardView';
import { getLevelBadge } from '@/lib/cardLevel';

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
}

export function CardTable({ cards, level, title, subtitle, onCardClick, selectedIndices = [], disabledIndices = [], handLabels = {}, size = 'md' }: CardTableProps) {
  return (
    <div className="w-full">
      {(title || subtitle) && (
        <div className="text-center mb-3">
          {title && <h3 className="text-lg font-bold text-white">{title}</h3>}
          {subtitle && <p className="text-sm text-yellow-300">{subtitle}</p>}
        </div>
      )}
      <div className="bg-[#1a472a] rounded-xl p-3 shadow-inner">
        <div className="flex flex-wrap justify-center gap-2">
          {cards.map((card, i) => (
            <CardView
              key={card.id ?? `${card.rank}-${card.suit ?? 'j'}-${i}`}
              card={card}
              level={level}
              size={size}
              highlight={getLevelBadge(card, level) === 'wild'}
              selected={selectedIndices.includes(i)}
              disabled={disabledIndices.includes(i)}
              handLabel={handLabels[i]}
              onClick={onCardClick ? () => onCardClick(i) : undefined}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
