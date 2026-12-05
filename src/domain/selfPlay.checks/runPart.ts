import { describe, expect, it } from 'vitest';
import { addReport, emptyStats, selfPlayMatch } from '../selfPlay';
import type { MatchDealReport } from '../selfPlay';

const DEALS_PER_PART = 500;
const CHUNK = 50;

/** 每打完一副让出一次事件循环：CI 机器慢，长时间不让出会让 Vitest 进程间通信超时。 */
export const yieldToEventLoop = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * 2000 副自动对打的第 part 组（1–4）：电脑四家按整局规则一局接一局地打（进贡、还贡、升级、过 A），
 * 每组打满 500 副为止；整局种子从 part*10000 起。
 */
export function runSelfPlayPart(part: number): void {
  const total = emptyStats();
  let nextMatchSeed = part * 10_000;
  let matchSeed = nextMatchSeed;
  let deals: Generator<MatchDealReport> | null = null;
  const nextDeal = (): MatchDealReport => {
    for (;;) {
      if (!deals) {
        matchSeed = nextMatchSeed;
        nextMatchSeed += 1;
        deals = selfPlayMatch(matchSeed);
      }
      const step = deals.next();
      if (!step.done) return step.value;
      deals = null;
    }
  };

  describe(`电脑玩家整局自动对打（2000 副的第 ${part} 组）`, () => {
    for (let start = 1; start <= DEALS_PER_PART; start += CHUNK) {
      it(`第 ${start}–${start + CHUNK - 1} 副：零非法动作、零卡死，进贡还贡升级都合规，实体牌和名次对得上`, async () => {
        for (let index = 0; index < CHUNK; index += 1) {
          const report = nextDeal();
          addReport(total, report, `整局 ${matchSeed} 第 ${report.dealNumber} 副`);
          expect(total.errors).toEqual([]);
          await yieldToEventLoop();
        }
      }, 120_000);
    }

    it('这 500 副都打完了，并且覆盖到双下、接风、炸弹、逢人配替代、单贡、双贡、抗贡和过 A', () => {
      console.info(JSON.stringify({ part, ...total, errors: total.errors.length }));
      expect(total.games).toBe(DEALS_PER_PART);
      expect(total.doubleDowns).toBeGreaterThan(0);
      expect(total.jiefeng).toBeGreaterThan(0);
      expect(total.bombs).toBeGreaterThan(0);
      expect(total.wildSubstitutions).toBeGreaterThan(0);
      expect(total.singleTributes).toBeGreaterThan(0);
      expect(total.doubleTributes).toBeGreaterThan(0);
      expect(total.antiTributes).toBeGreaterThan(0);
      expect(total.matchesWon).toBeGreaterThan(0);
    });
  });
}
