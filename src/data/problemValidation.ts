import type { MemoryProblem } from '@/types/guandan';
import { RULESET_CONFIG, RULESET_ID, SUITS, STANDARD_RANKS } from '@/domain/guandanRules';
import { renderCountQuestion } from './memoryQuestions';

export interface DataIssue {
  problemId: string;
  message: string;
}

function totalCopies(targetRank: MemoryProblem['countScenario']['targetRank']): number {
  if (targetRank === 'jk' || targetRank === 'JK') return RULESET_CONFIG.jokersPerColor;
  return RULESET_CONFIG.deckCopies * SUITS.length;
}

export function validateMemoryProblem(problem: MemoryProblem): DataIssue[] {
  const issues: DataIssue[] = [];
  const add = (message: string) => issues.push({ problemId: problem.id, message: `${problem.id}: ${message}` });
  const scenario = problem.countScenario;

  if (problem.rulesetId !== RULESET_ID) add(`规则版本必须是 ${RULESET_ID}`);
  if (!problem.question.trim()) add('题干不能为空');
  if (!problem.explanation.trim()) add('解析不能为空');
  if (problem.options.length < 2) add('至少需要两个选项');
  if (!Number.isInteger(problem.correctIndex) || problem.correctIndex < 0 || problem.correctIndex >= problem.options.length) {
    add('correctIndex 超出选项范围');
  }
  if (!scenario) {
    add('计数题必须指定结构化场景');
    return issues;
  }
  if (!STANDARD_RANKS.some((rank) => rank === scenario.level) ||
      ![...STANDARD_RANKS, 'jk', 'JK'].some((rank) => rank === scenario.targetRank)) {
    add('级牌或目标点数不是合法牌面');
    return issues;
  }
  if (!Number.isInteger(scenario.playedCount) || !Number.isInteger(scenario.selfCount) || scenario.playedCount < 0 || scenario.selfCount < 0) {
    add('已出数量和本人持牌数量必须为非负整数');
    return issues;
  }

  const available = totalCopies(scenario.targetRank);
  const remaining = available - scenario.playedCount - scenario.selfCount;
  if (remaining < 0) {
    add(`已知数量超出目标牌库存（总数 ${available}，已出 ${scenario.playedCount}，本人 ${scenario.selfCount}）`);
    return issues;
  }

  const canonical = renderCountQuestion(scenario);
  if (canonical.question !== problem.question || canonical.explanation !== problem.explanation) {
    add('题干或解析与结构化场景不一致');
  }

  const numericOptions = problem.options.map((option) => {
    const match = option.match(/^(\d+)张$/);
    return match ? Number(match[1]) : Number.NaN;
  });
  if (numericOptions.some((value) => !Number.isInteger(value))) add('数量选项必须完整表示为非负整数张');
  const matchingIndices = numericOptions.flatMap((value, index) => value === remaining ? [index] : []);
  if (matchingIndices.length !== 1 || matchingIndices[0] !== problem.correctIndex) {
    add('标准答案必须唯一且与双副牌数量计算一致');
  }
  return issues;
}

export function validateMemoryProblems(problems: MemoryProblem[]): DataIssue[] {
  const issues = problems.flatMap(validateMemoryProblem);
  const seen = new Set<string>();
  for (const problem of problems) {
    if (seen.has(problem.id)) issues.push({ problemId: problem.id, message: `${problem.id}: 题目 ID 重复` });
    seen.add(problem.id);
  }
  return issues;
}
