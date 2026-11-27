import { CardView } from '@/components/CardView';
import { countWildCards } from '@/lib/cardLevel';
import type { Card, GameLevel } from '@/types/guandan';

interface ArrangeRoundContextProps {
  level: GameLevel;
  cards: Card[];
}

export function ArrangeRoundContext({ level, cards }: ArrangeRoundContextProps) {
  const wildCount = countWildCards(cards, level);
  const levelCount = cards.filter((card) => card.rank === level && card.suit !== null && card.suit !== 'hearts').length;
  const sample: Card = { rank: level, suit: 'hearts' };

  return (
    <section
      aria-label={`本题打${level}`}
      data-testid="arrange-round-context"
      className="flex items-center gap-3 rounded-xl border border-yellow-400/40 bg-[#1a3d26] p-3"
    >
      <div className="shrink-0 pt-2 pr-2">
        <CardView card={sample} level={level} size="sm" />
      </div>
      <div className="min-w-0 space-y-1 text-sm leading-relaxed">
        <p className="font-bold text-yellow-200">本题打 {level}</p>
        <p className="text-xs text-gray-200">
          红桃 {level} 是<span className="font-bold text-yellow-300">逢人配</span>
          ，可替代任意非王牌（左侧仅为示意，不计入 27 张手牌）。
        </p>
        <p className="text-xs text-gray-300">
          {wildCount > 0
            ? `你的手牌里有 ${wildCount} 张逢人配（带金色“配”）。`
            : '本题手牌没有逢人配。'}
          {levelCount > 0 && (
            <>其余 {levelCount} 张 {level} 是普通级牌（带蓝色“级”），比 A 大，但不能替代别的牌。</>
          )}
        </p>
      </div>
    </section>
  );
}
