import { describe, expect, it } from 'vitest';
import { applyGameAction, openingState } from './guandanGame';
import type { GameAction } from './guandanGame';
import { matchSayings } from './sayings';
import type { SayingScene } from './sayings';
import { selfPlay } from './selfPlay';
import { yieldToEventLoop } from './selfPlay.checks/runPart';

const DEALS = 200;

/** 12 条口诀的全部分支（照设计第 5 节手写）。 */
const BRANCHES = [
  'lastOneTwo:avoid:single', 'lastOneTwo:avoid:pair', 'partner:pass',
  'bomb5not4:stop', 'bomb5not4:holdBomb', 'six:stop', 'six:lead:triple+tripleWithPair',
  'bomb7not8:stop', 'bomb7not8:holdBomb', 'firstStraight:stop',
  'lead5pair:lead:pair', 'lead9single10pair:lead:single', 'lead9single10pair:lead:pair', 'lead78:free',
  'smallSingles:lead:single', 'jokerSingle:lead:single', 'jokerSingle:lead:tripleWithPair', 'unclearPair:lead:pair',
];

function branchOf(scene: SayingScene): string {
  const { advice } = scene;
  return advice.kind === 'lead' || advice.kind === 'avoid' ? `${scene.id}:${advice.kind}:${advice.types.join('+')}` : `${scene.id}:${advice.kind}`;
}

describe(`口诀场景在 ${DEALS} 副自动对打里出现多少次`, () => {
  it('每一步对出牌的人判定口诀不抛错；12 条口诀的每个分支都出现过，打出每条的次数', async () => {
    const counts = new Map<string, number>();
    let turns = 0;
    let turnsWithSaying = 0;
    for (let seed = 0; seed < DEALS; seed += 1) {
      const { game, error } = selfPlay(seed);
      expect(error, `seed ${seed}`).toBeUndefined();
      let state = openingState(game);
      for (const entry of game.state.history) {
        const scenes = matchSayings(state, entry.player);
        turns += 1;
        if (scenes.length > 0) turnsWithSaying += 1;
        for (const scene of scenes) counts.set(branchOf(scene), (counts.get(branchOf(scene)) ?? 0) + 1);
        // 核对同回合口诀不互掐：跟牌不同时出现 holdBomb 与 stop；领出不同时 avoid 与 lead 同一牌型，也不同时触发互相矛盾的张数 lead 口诀。
        const kinds = new Set(scenes.map((scene) => scene.advice.kind));
        expect(kinds.has('holdBomb') && kinds.has('stop'), `seed ${seed} holdBomb+stop`).toBe(false);
        const avoided = new Set(scenes.flatMap((scene) => (scene.advice.kind === 'avoid' ? scene.advice.types : [])));
        for (const scene of scenes) {
          if (scene.advice.kind === 'lead') {
            expect(scene.advice.types.some((type) => avoided.has(type)), `seed ${seed} avoid+lead 冲突`).toBe(false);
          }
        }
        const countLeads = scenes.filter((scene) => scene.advice.kind === 'lead' && scene.count !== undefined);
        expect(countLeads.length, `seed ${seed} 多条张数领出口诀互掐`).toBeLessThanOrEqual(1);
        const action: GameAction = entry.action === 'pass'
          ? { type: 'pass' }
          : { type: 'play', cardIds: (entry.cards ?? []).map((card) => card.id ?? ''), patternType: entry.pattern?.type, wildAssignments: entry.pattern?.wildAssignments };
        const result = applyGameAction(state, entry.player, action);
        expect(result.valid, `seed ${seed}`).toBe(true);
        state = result.state;
      }
      await yieldToEventLoop();
    }
    const table = Object.fromEntries(BRANCHES.map((branch) => [branch, counts.get(branch) ?? 0]));
    console.info(JSON.stringify({ deals: DEALS, turns, turnsWithSaying, ...table }));
    expect([...counts.keys()].filter((branch) => !BRANCHES.includes(branch))).toEqual([]);
    for (const branch of BRANCHES) expect(counts.get(branch) ?? 0, branch).toBeGreaterThan(0);
  }, 480_000);
});
