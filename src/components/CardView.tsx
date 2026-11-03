import type { Card } from '@/types/guandan';
import { SUIT_SYMBOLS, SUIT_COLORS } from '@/types/guandan';

interface CardViewProps {
  card: Card;
  size?: 'sm' | 'md' | 'lg';
  highlight?: boolean;
  onClick?: () => void;
  selected?: boolean;
  disabled?: boolean; // 已分配，不可点击
  handLabel?: string; // 已分配时显示第几手
}

export function CardView({ card, size = 'md', highlight, onClick, selected, disabled, handLabel }: CardViewProps) {
  const w = size === 'sm' ? (onClick ? 44 : 40) : size === 'md' ? 56 : 72;
  const h = size === 'sm' ? 56 : size === 'md' ? 80 : 102;
  const fontSize = size === 'sm' ? 14 : size === 'md' ? 18 : 22;
  const suitSize = size === 'sm' ? 12 : size === 'md' ? 16 : 20;
  const color = card.suit ? SUIT_COLORS[card.suit] : card.rank === 'jk' ? '#c41e3a' : '#1a1a1a';
  const suit = card.suit ? SUIT_SYMBOLS[card.suit] : '';
  const label = card.rank === 'JK' ? 'JOKER' : card.rank === 'jk' ? 'joker' : card.rank;

  const Tag = onClick ? 'button' : 'div';
  const suitName = card.suit ? { hearts: '红桃', spades: '黑桃', diamonds: '方块', clubs: '梅花' }[card.suit] : '';
  const accessibleName = `${suitName}${card.rank === 'JK' ? '大王' : card.rank === 'jk' ? '小王' : card.rank}${card.isWild ? '，配牌' : ''}${handLabel ? `，已分到第${handLabel}手` : ''}`;

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      disabled={onClick ? disabled : undefined}
      aria-label={accessibleName}
      aria-pressed={onClick ? !!selected : undefined}
      onClick={disabled ? undefined : onClick}
      className={`
        relative inline-flex flex-col items-center justify-center rounded-lg bg-white shadow-md
        shrink-0 p-0 transition-all duration-150 select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400
        ${disabled ? 'opacity-40 grayscale cursor-not-allowed' : onClick ? 'cursor-pointer active:scale-95' : ''}
        ${selected ? 'ring-2 ring-yellow-400 shadow-lg -translate-y-1 bg-yellow-50' : ''}
      `}
      style={{
        width: w,
        height: h,
        border: highlight && !selected ? '2px solid #fbbf24' : disabled ? '1px solid #9ca3af' : '1px solid #d1d5db',
      }}
    >
      {card.isWild && !disabled && (
        <span className="absolute -top-2 -right-2 bg-yellow-400 text-[10px] font-bold px-1.5 py-0.5 rounded-full text-yellow-900 z-10">
          配
        </span>
      )}
      {handLabel && (
        <span className="absolute -top-2 -left-1 bg-gray-600 text-[9px] font-bold px-1 py-0.5 rounded text-white z-10">
          {handLabel}
        </span>
      )}
      {selected && (
        <span aria-hidden="true" className="absolute -bottom-1 -right-1 rounded-full bg-yellow-400 px-1 text-[10px] font-bold text-yellow-950">✓</span>
      )}
      {card.suit ? (
        <>
          <span style={{ color, fontSize: suitSize, lineHeight: 1 }}>{suit}</span>
          <span style={{ color, fontSize, fontWeight: 700, lineHeight: 1 }}>{label}</span>
          <span style={{ color, fontSize: suitSize, lineHeight: 1, transform: 'rotate(180deg)' }}>{suit}</span>
        </>
      ) : (
        <span
          style={{
            color,
            fontSize: size === 'sm' ? 10 : size === 'md' ? 12 : 14,
            fontWeight: 700,
            textAlign: 'center',
            lineHeight: 1.1,
          }}
        >
          {label}
        </span>
      )}
    </Tag>
  );
}
