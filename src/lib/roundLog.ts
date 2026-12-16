import type { TableGame } from '@/domain/guandanGame';
import type { ReviewStep } from '@/domain/tableCoach';
import type { PlayerPosition } from '@/types/simulation';
import { POSITION_ORDER } from '@/types/simulation';

/**
 * 线性提取当前这一圈（或桌面刚清空时的上一圈）的出牌步骤。
 * 与 replayDeal(game) 后切最后一段完全一致，但无需逐手 structuredClone 重放。
 */
export function extractCurrentRound(game: TableGame): ReviewStep[] {
  const history = game.state.history;
  if (history.length === 0) return [];

  const counts: Record<PlayerPosition, number> = {
    self: game.initialHands.self.length,
    enemy1: game.initialHands.enemy1.length,
    teammate: game.initialHands.teammate.length,
    enemy2: game.initialHands.enemy2.length,
  };

  let hasLastHand = false;
  let lastPlayer: PlayerPosition | null = null;
  let passCount = 0;
  let roundSteps: ReviewStep[] = [];

  for (let index = 0; index < history.length; index += 1) {
    const entry = history[index];
    const leads = !hasLastHand || lastPlayer === entry.player;
    const play = entry.cards && entry.pattern ? { cards: entry.cards, pattern: entry.pattern } : undefined;
    const step: ReviewStep = {
      index,
      player: entry.player,
      play,
      cardsBefore: counts[entry.player],
      leads,
    };

    if (leads) {
      roundSteps = [step];
    } else {
      roundSteps.push(step);
    }

    if (entry.action === 'play') {
      counts[entry.player] = Math.max(0, counts[entry.player] - (entry.cards?.length ?? 0));
      hasLastHand = true;
      lastPlayer = entry.player;
      passCount = 0;
    } else {
      passCount += 1;
      let activeCount = 0;
      for (const pos of POSITION_ORDER) {
        if (counts[pos] > 0) activeCount += 1;
      }
      const lastActive = lastPlayer ? counts[lastPlayer] > 0 : false;
      const passesNeeded = activeCount - (lastActive ? 1 : 0);
      if (passCount >= passesNeeded) {
        hasLastHand = false;
        passCount = 0;
      }
    }
  }

  return roundSteps;
}
