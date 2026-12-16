import type { Card, GameLevel } from '@/types/guandan';
import { SUIT_SYMBOLS, SUIT_COLORS } from '@/types/guandan';
import { getLevelBadge } from '@/lib/cardLevel';

interface CardViewProps {
  card: Card;
  level?: GameLevel; // 本题打几；传入后显示“级”/“配”徽标
  size?: 'xs' | 'sm' | 'md' | 'lg';
  highlight?: boolean;
  onClick?: () => void;
  selected?: boolean;
  disabled?: boolean; // 已分配，不可点击
  handLabel?: string; // 已分配时显示第几手
  /** center = 常规平铺居中显示；stack = 竖列叠放（顶部 26px 清晰露出点数、花色与徽标）。 */
  layout?: 'center' | 'stack';
}

export function CardView({ card, level, size = 'md', highlight, onClick, selected, disabled, handLabel, layout = 'center' }: CardViewProps) {
  const isStack = layout === 'stack';
  const w = isStack ? 44 : size === 'xs' ? 28 : size === 'sm' ? (onClick ? 44 : 40) : size === 'md' ? 56 : 72;
  const h = isStack ? 58 : size === 'xs' ? 38 : size === 'sm' ? 56 : size === 'md' ? 80 : 102;
  const fontSize = size === 'xs' ? 13 : size === 'sm' ? 14 : size === 'md' ? 18 : 22;
  const suitSize = size === 'xs' ? 10 : size === 'sm' ? 12 : size === 'md' ? 16 : 20;
  const color = card.suit ? SUIT_COLORS[card.suit] : card.rank === 'JK' ? '#c41e3a' : '#1a1a1a';
  const suit = card.suit ? SUIT_SYMBOLS[card.suit] : '';
  const label = card.rank === 'JK' ? '大王' : card.rank === 'jk' ? '小王' : card.rank;

  const Tag = onClick ? 'button' : 'div';
  const suitName = card.suit ? { hearts: '红桃', spades: '黑桃', diamonds: '方块', clubs: '梅花' }[card.suit] : '';
  const badge = getLevelBadge(card, level);
  const badgeName = badge === 'wild' ? '，逢人配' : badge === 'level' ? '，级牌' : '';
  const accessibleName = `${suitName}${card.rank === 'JK' ? '大王' : card.rank === 'jk' ? '小王' : card.rank}${badgeName}${handLabel ? `，已分到第${handLabel}手` : ''}`;

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      disabled={onClick ? disabled : undefined}
      aria-label={accessibleName}
      aria-pressed={onClick ? !!selected : undefined}
      onClick={disabled ? undefined : onClick}
      className={`
        relative inline-flex flex-col ${isStack ? 'items-stretch justify-between px-1 py-0.5' : 'items-center justify-center p-0'} rounded-lg bg-white shadow-md
        shrink-0 transition-all duration-150 select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400
        ${disabled ? 'opacity-35 grayscale cursor-not-allowed' : onClick ? 'cursor-pointer active:scale-95' : ''}
        ${selected ? (isStack ? 'ring-2 ring-yellow-400 shadow-lg bg-yellow-50 translate-x-0.5' : 'ring-2 ring-yellow-400 shadow-lg -translate-y-1 bg-yellow-50') : ''}
      `}
      style={{
        width: w,
        height: h,
        border: selected ? '2px solid #facc15' : highlight ? '2px solid #fbbf24' : disabled ? '1px solid #9ca3af' : '1px solid #d1d5db',
      }}
    >
      {isStack ? (
        <>
          <div className="flex w-full items-center justify-between leading-none">
            <span className="inline-flex items-baseline gap-0.5 font-bold" style={{ color, fontSize: card.suit ? 13 : 11 }}>
              {card.suit ? (
                <>
                  <span style={{ fontSize: 11 }}>{suit}</span>
                  <span>{label}</span>
                </>
              ) : (
                <span>{label}</span>
              )}
            </span>
            {selected ? (
              <span aria-hidden="true" className="rounded-full bg-yellow-400 px-1 text-[9px] font-bold leading-tight text-yellow-950">✓</span>
            ) : badge ? (
              <span
                data-badge={badge}
                aria-hidden="true"
                className={`rounded px-1 text-[9px] font-bold leading-tight ${
                  badge === 'wild' ? 'bg-yellow-400 text-yellow-950' : 'bg-sky-500 text-white'
                }`}
              >
                {badge === 'wild' ? '配' : '级'}
              </span>
            ) : null}
          </div>
          {badge && selected && (
            <span data-badge={badge} aria-hidden="true" className="sr-only">{badge === 'wild' ? '配' : '级'}</span>
          )}
          <div className="flex flex-1 items-end justify-center pb-1 leading-none" aria-hidden="true">
            {card.suit ? (
              <span style={{ color, fontSize: 17, opacity: 0.85 }}>{suit}</span>
            ) : (
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill={card.rank === 'JK' ? color : 'none'} stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.85 }}>
                <path d="M3 18h18l-2-10-4 4-3-6-3 6-4-4-2 10z" />
              </svg>
            )}
          </div>
        </>
      ) : (
        <>
          {badge && (
            <span
              data-badge={badge}
              aria-hidden="true"
              className={`absolute z-10 rounded-full font-bold ${size === 'xs' ? '-top-1.5 -right-1.5 px-1 text-[9px]' : '-top-2 -right-2 px-1.5 py-0.5 text-[10px]'} ${
                badge === 'wild' ? 'bg-yellow-400 text-yellow-900' : 'bg-sky-500 text-white'
              }`}
            >
              {badge === 'wild' ? '配' : '级'}
            </span>
          )}
          {handLabel && (
            <span aria-hidden="true" className="absolute -top-2 -left-1 bg-gray-600 text-[9px] font-bold px-1 py-0.5 rounded text-white z-10">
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
              {size !== 'xs' && <span style={{ color, fontSize: suitSize, lineHeight: 1, transform: 'rotate(180deg)' }}>{suit}</span>}
            </>
          ) : (
            <span
              style={{
                color,
                fontSize: size === 'xs' ? 9 : size === 'sm' ? 10 : size === 'md' ? 12 : 14,
                fontWeight: 700,
                textAlign: 'center',
                lineHeight: 1.1,
              }}
            >
              {label}
            </span>
          )}
        </>
      )}
    </Tag>
  );
}
