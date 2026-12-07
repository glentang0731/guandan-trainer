import { describe, expect, it } from 'vitest';
import { HOUSE_RULES } from './houseRules';

describe('开打前对规则清单', () => {
  it('每条都有训练器做法、可能不一样的地方和一句可以问的话，ID 不重复', () => {
    expect(new Set(HOUSE_RULES.map((rule) => rule.id)).size).toBe(HOUSE_RULES.length);
    for (const rule of HOUSE_RULES) {
      for (const text of [rule.topic, rule.trainer, rule.maybe, rule.ask]) expect(text.trim().length).toBeGreaterThan(1);
      expect(rule.ask).toMatch(/？$/);
    }
  });

  it('引用的规则说明对得上题目', () => {
    const trainer = Object.fromEntries(HOUSE_RULES.map((rule) => [rule.id, rule.trainer]));
    expect(trainer['upgrade-cap']).toContain('升到 A 为止');
    expect(trainer['pass-a']).toContain('过 A');
    expect(trainer['double-tie']).toContain('上家');
    expect(trainer.anti).toContain('两张大王');
    expect(trainer.return).toContain('2–10');
    expect(trainer.wild).toContain('红桃当前级牌是逢人配');
    expect(trainer.bombs).toContain('同花顺');
    expect(trainer.jiefeng).toContain('接风');
    expect(trainer['first-lead']).toContain('抗贡由头游先出');
  });

  it('不写“最优”', () => {
    expect(JSON.stringify(HOUSE_RULES)).not.toMatch(/最优|最少手数/);
  });
});
