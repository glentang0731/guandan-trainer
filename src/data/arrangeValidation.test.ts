import { describe, expect, it } from 'vitest';
import { arrangeProblems } from './arrangeQuestions';
import { validateArrangeProblem, validateArrangeProblems } from './arrangeValidation';

describe('arrange question bank', () => {
  it('provides twelve versioned 27-card puzzles with new progress IDs', () => {
    expect(arrangeProblems).toHaveLength(12);
    expect(arrangeProblems.every((problem) => problem.id.endsWith('-v2'))).toBe(true);
    expect(arrangeProblems.every((problem) => problem.cards.length === 27)).toBe(true);
    expect(new Set(arrangeProblems.map((problem) => problem.id)).size).toBe(12);
  });

  it('validates every reference group against the shared rules engine', () => {
    expect(validateArrangeProblems(arrangeProblems)).toEqual([]);
  });

  it('covers each physical card exactly once in the reference partition', () => {
    for (const problem of arrangeProblems) {
      const ids = problem.referenceGroups.flatMap((hand) => hand.cardIds);
      expect(ids).toHaveLength(27);
      expect(new Set(ids).size).toBe(27);
      expect(new Set(ids)).toEqual(new Set(problem.cards.map((card) => card.id)));
    }
  });

  it('uses a validated hand-count target and never calls it the proven minimum', () => {
    for (const problem of arrangeProblems) {
      expect(problem.targetHands).toBe(problem.referenceGroups.length);
      expect(problem.explanation).toContain('参考手数上限');
      expect(problem.explanation).toContain('不代表已证明的全局最少手数');
      expect(problem.explanation).not.toContain('最优解');
    }
  });

  it('rejects a reference group whose declared pattern is incorrect', () => {
    const problem = arrangeProblems[0];
    const corrupted = structuredClone(problem);
    corrupted.referenceGroups[0].type = 'bomb';
    expect(validateArrangeProblem(corrupted).some((issue) => issue.message.includes('不能由当前规则引擎识别'))).toBe(true);
  });

  it('rejects a reference partition that omits an entity card', () => {
    const problem = arrangeProblems[0];
    const corrupted = structuredClone(problem);
    corrupted.referenceGroups[0].cardIds.pop();
    expect(validateArrangeProblem(corrupted).some((issue) => issue.message.includes('漏掉实体牌'))).toBe(true);
  });
});
