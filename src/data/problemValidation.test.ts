import { describe, expect, it } from 'vitest';
import { memoryProblems } from '@/lib/pokerData';
import { validateMemoryProblems } from './problemValidation';
import { QUESTION_BANK_STATUS } from './questionBankStatus';

describe('validated memory-question bank', () => {
  it('contains ten ruleset-v1 questions whose unique answers match two-deck counts', () => {
    expect(memoryProblems).toHaveLength(10);
    expect(validateMemoryProblems(memoryProblems)).toEqual([]);
  });

  it('rejects an answer choice that disagrees with the computed remainder', () => {
    const inconsistent = { ...memoryProblems[0], correctIndex: 0 };
    expect(validateMemoryProblems([inconsistent]).map((issue) => issue.message)).toContain(
      'm1-v2: 标准答案必须唯一且与双副牌数量计算一致',
    );
  });

  it('rejects a count scenario that exceeds the physical card inventory', () => {
    const impossible = {
      ...memoryProblems[0],
      countScenario: { ...memoryProblems[0].countScenario, playedCount: 9 },
    };
    expect(validateMemoryProblems([impossible]).map((issue) => issue.message)).toContain(
      'm1-v2: 已知数量超出目标牌库存（总数 8，已出 9，本人 0）',
    );
  });

  it('opens decision practice only as the engine-checked teamplay quiz', () => {
    const enabled = Object.entries(QUESTION_BANK_STATUS).filter(([, status]) => status.enabled).map(([type]) => type);
    expect(enabled).toEqual(['arrange', 'memory', 'decision']);
    expect(QUESTION_BANK_STATUS.decision.reason).toContain('teamplay');
  });

  it('rejects question text drifting away from the single structured source', () => {
    const edited = { ...memoryProblems[0], question: '你手里有1张7' };
    expect(validateMemoryProblems([edited]).some((issue) => issue.message.includes('题干或解析与结构化场景不一致'))).toBe(true);
  });

  it('rejects an invalid level received at runtime', () => {
    const edited = { ...memoryProblems[0], countScenario: { ...memoryProblems[0].countScenario } };
    Object.assign(edited.countScenario, { level: 'invalid' });
    expect(validateMemoryProblems([edited]).some((issue) => issue.message.includes('不是合法牌面'))).toBe(true);
  });
});
