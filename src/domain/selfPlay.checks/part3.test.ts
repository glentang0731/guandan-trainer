import { describe, expect, it } from 'vitest';
import { selfPlayBatch } from '../selfPlay';

describe('电脑玩家自动对打（2000 副的第 3 组）', () => {
  it('种子 1001–1500：零非法动作、零卡死、实体牌和名次都对得上', () => {
    const stats = selfPlayBatch(1001, 1500);
    console.info(JSON.stringify({ ...stats, errors: stats.errors.length }));
    expect(stats.errors).toEqual([]);
    expect(stats.games).toBe(500);
    expect(stats.doubleDowns).toBeGreaterThan(0);
    expect(stats.jiefeng).toBeGreaterThan(0);
    expect(stats.bombs).toBeGreaterThan(0);
    expect(stats.wildSubstitutions).toBeGreaterThan(0);
  }, 600_000);
});
