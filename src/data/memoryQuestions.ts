import type { MemoryProblem } from '@/types/guandan';
import { createDeck, RULESET_ID } from '@/domain/guandanRules';

type CountScenario = MemoryProblem['countScenario'];

export function renderCountQuestion(scenario: CountScenario): Pick<MemoryProblem, 'question' | 'explanation'> {
  const label = scenario.targetRank === 'JK' ? '大王' : scenario.targetRank === 'jk' ? '小王' : scenario.targetRank;
  const total = createDeck().filter((card) => card.rank === scenario.targetRank).length;
  const remaining = total - scenario.playedCount - scenario.selfCount;
  return {
    question: `打${scenario.level}。两副牌共有${total}张${label}；已经打出${scenario.playedCount}张${label}，你手里有${scenario.selfCount}张${label}。其他三家合计还持有几张${label}？（按实体牌原点数计数，不按逢人配替代点数计数。）`,
    explanation: `${label}共${total}张；已出${scenario.playedCount}张，本人持有${scenario.selfCount}张。${total} − ${scenario.playedCount} − ${scenario.selfCount} = ${remaining}，其他三家合计还持有${remaining}张。这个数量不能证明牌在某一家手里，也不能证明他们能组成哪种牌型。`,
  };
}

interface MemorySpec {
  id: string;
  scenario: CountScenario;
  options: string[];
  correctIndex: number;
  difficulty: MemoryProblem['difficulty'];
}

const specs: MemorySpec[] = [
  { id: 'm1-v2', scenario: { level: '7', targetRank: '7', playedCount: 3, selfCount: 0 }, options: ['4张', '5张', '6张', '7张'], correctIndex: 1, difficulty: 'easy' },
  { id: 'm2-v2', scenario: { level: '8', targetRank: 'A', playedCount: 2, selfCount: 1 }, options: ['4张', '5张', '6张', '7张'], correctIndex: 1, difficulty: 'easy' },
  { id: 'm3-v2', scenario: { level: '5', targetRank: 'jk', playedCount: 1, selfCount: 1 }, options: ['0张', '1张', '2张', '3张'], correctIndex: 0, difficulty: 'easy' },
  { id: 'm4-v2', scenario: { level: '9', targetRank: '9', playedCount: 4, selfCount: 1 }, options: ['2张', '3张', '4张', '5张'], correctIndex: 1, difficulty: 'easy' },
  { id: 'm5-v2', scenario: { level: '6', targetRank: '6', playedCount: 4, selfCount: 1 }, options: ['2张', '3张', '4张', '5张'], correctIndex: 1, difficulty: 'medium' },
  { id: 'm6-v2', scenario: { level: '5', targetRank: '5', playedCount: 3, selfCount: 2 }, options: ['1张', '2张', '3张', '4张'], correctIndex: 2, difficulty: 'medium' },
  { id: 'm7-v2', scenario: { level: 'A', targetRank: 'A', playedCount: 5, selfCount: 0 }, options: ['1张', '2张', '3张', '4张'], correctIndex: 2, difficulty: 'medium' },
  { id: 'm8-v2', scenario: { level: '8', targetRank: 'Q', playedCount: 2, selfCount: 2 }, options: ['2张', '3张', '4张', '5张'], correctIndex: 2, difficulty: 'medium' },
  { id: 'm9-v2', scenario: { level: '7', targetRank: '3', playedCount: 4, selfCount: 3 }, options: ['0张', '1张', '2张', '3张'], correctIndex: 1, difficulty: 'hard' },
  { id: 'm10-v2', scenario: { level: 'K', targetRank: 'K', playedCount: 6, selfCount: 1 }, options: ['0张', '1张', '2张', '3张'], correctIndex: 1, difficulty: 'hard' },
];

export const memoryProblems: MemoryProblem[] = specs.map((spec) => ({
  id: spec.id,
  rulesetId: RULESET_ID,
  countScenario: spec.scenario,
  options: spec.options,
  correctIndex: spec.correctIndex,
  difficulty: spec.difficulty,
  ...renderCountQuestion(spec.scenario),
}));
