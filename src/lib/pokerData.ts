import type { Card } from '@/types/guandan';
import { classifyHand, getPreferredPattern, patternLabel } from '@/domain/guandanRules';

export { arrangeProblems } from '@/data/arrangeQuestions';

export { memoryProblems } from '@/data/memoryQuestions';

export function getProblemById<T extends { id: string }>(arr: T[], id: string): T | undefined {
  return arr.find(p => p.id === id);
}

export function getAvailableProblemIds(problemIds: string[], progress: { problemMap: Record<string, { status: string }> }): string[] {
  const pool = problemIds.filter((pid: string) => {
    const pp = progress.problemMap[pid];
    return !pp || pp.status !== 'mastered';
  });
  if (pool.length === 0) return problemIds;
  return pool;
}

// ==================== Shared rules-engine adapter ====================

/** Compatibility adapter for existing components; classification comes only from the frozen ruleset. */
export function validateHand(cards: Card[], level: string): { valid: boolean; type: string } {
  const result = classifyHand(cards, level);
  const preferred = getPreferredPattern(result.patterns, level);
  if (result.valid && preferred) return { valid: true, type: patternLabel(preferred) };
  return { valid: false, type: result.reason ?? '未知牌型' };
}
