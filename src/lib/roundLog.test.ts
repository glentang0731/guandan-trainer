import { describe, expect, it } from 'vitest';
import { applyGameAction, createTableGame } from '@/domain/guandanGame';
import { decideAction } from '@/domain/tableAI';
import { replayDeal } from '@/domain/tableCoach';
import { extractCurrentRound } from './roundLog';

describe('extractCurrentRound', () => {
  it('在 25 副完整牌局的每一步都与 replayDeal 切出的当前圈完全一致', () => {
    let checkedSteps = 0;
    for (let seed = 1; seed <= 25; seed += 1) {
      const game = createTableGame(seed);
      let state = game.state;
      expect(extractCurrentRound({ ...game, state })).toEqual([]);

      let guard = 0;
      while (state.table.phase === 'playing' && guard < 300) {
        guard += 1;
        const pos = state.table.currentPlayer;
        const decided = decideAction(state, pos);
        const applied = applyGameAction(state, pos, decided.action);
        state = applied.valid ? applied.state : applyGameAction(state, pos, { type: 'pass' }).state;
      }
      expect(state.table.phase).toBe('gameOver');

      // 一次 replayDeal 算出权威全步骤，再逐前缀核对每一步的当前圈提取结果
      const fullSteps = replayDeal({ ...game, state });
      for (let len = 1; len <= fullSteps.length; len += 1) {
        const prefixState = { ...state, history: state.history.slice(0, len) };
        const prefixSteps = fullSteps.slice(0, len);
        const start = prefixSteps.map((step) => step.leads).lastIndexOf(true);
        const expected = start < 0 ? [] : prefixSteps.slice(start);
        expect(extractCurrentRound({ ...game, state: prefixState }), `seed=${seed} len=${len}`).toEqual(expected);
        checkedSteps += 1;
      }
    }
    expect(checkedSteps).toBeGreaterThan(1000);
  }, 30_000);
});
