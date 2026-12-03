import { describe, expect, it } from 'vitest';
import { selfPlayBatch } from '../selfPlay';
import type { BatchStats } from '../selfPlay';

const GAMES_PER_PART = 500;
const CHUNK = 50;

/** 每打完一副让出一次事件循环：CI 机器慢，长时间不让出会让 Vitest 进程间通信超时。 */
export const yieldToEventLoop = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** 2000 副自动对打的第 part 组（1–4），种子 (part-1)*500+1 到 part*500。 */
export function runSelfPlayPart(part: number): void {
  const from = (part - 1) * GAMES_PER_PART + 1;
  const total: BatchStats = { games: 0, errors: [], doubleDowns: 0, jiefeng: 0, bombs: 0, wildSubstitutions: 0, maxSteps: 0 };

  describe(`电脑玩家自动对打（2000 副的第 ${part} 组）`, () => {
    for (let start = from; start < from + GAMES_PER_PART; start += CHUNK) {
      const end = start + CHUNK - 1;
      it(`种子 ${start}–${end}：零非法动作、零卡死、实体牌和名次都对得上`, async () => {
        for (let seed = start; seed <= end; seed += 1) {
          const stats = selfPlayBatch(seed, seed);
          expect(stats.errors).toEqual([]);
          total.games += stats.games;
          total.doubleDowns += stats.doubleDowns;
          total.jiefeng += stats.jiefeng;
          total.bombs += stats.bombs;
          total.wildSubstitutions += stats.wildSubstitutions;
          total.maxSteps = Math.max(total.maxSteps, stats.maxSteps);
          await yieldToEventLoop();
        }
      }, 120_000);
    }

    it('这 500 副都打完了，并且覆盖到双下、接风、炸弹、逢人配替代', () => {
      console.info(JSON.stringify({ part, ...total, errors: total.errors.length }));
      expect(total.games).toBe(GAMES_PER_PART);
      expect(total.doubleDowns).toBeGreaterThan(0);
      expect(total.jiefeng).toBeGreaterThan(0);
      expect(total.bombs).toBeGreaterThan(0);
      expect(total.wildSubstitutions).toBeGreaterThan(0);
    });
  });
}
