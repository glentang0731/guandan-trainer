import type { ArrangeProblem, Card } from '@/types/guandan';
import { classifyHand, getPreferredPattern, isWildCard, RULESET_CONFIG, RULESET_ID } from '@/domain/guandanRules';
import type { DataIssue } from './problemValidation';

function inventoryKey(card: Card): string {
  return card.suit === null ? `joker:${card.rank}` : `${card.suit}:${card.rank}`;
}

export function validateArrangeProblem(problem: ArrangeProblem): DataIssue[] {
  const issues: DataIssue[] = [];
  const add = (message: string) => issues.push({ problemId: problem.id, message: `${problem.id}: ${message}` });

  if (problem.rulesetId !== RULESET_ID) add(`规则版本必须是 ${RULESET_ID}`);
  if (problem.cards.length !== RULESET_CONFIG.cardsPerPlayer) {
    add(`理牌题必须有 ${RULESET_CONFIG.cardsPerPlayer} 张，实际为 ${problem.cards.length} 张`);
  }

  const cardById = new Map<string, Card>();
  const inventory = new Map<string, number>();
  for (const card of problem.cards) {
    if (!card.id) {
      add('每张题面牌都必须有实体 cardId');
      continue;
    }
    if (cardById.has(card.id)) add(`实体 cardId 重复：${card.id}`);
    cardById.set(card.id, card);
    const key = inventoryKey(card);
    const count = (inventory.get(key) ?? 0) + 1;
    inventory.set(key, count);
    const limit = card.suit === null ? RULESET_CONFIG.jokersPerColor : RULESET_CONFIG.cardsPerPhysicalFace;
    if (count > limit) add(`${card.rank} ${card.suit ?? ''} 超过两副牌实体库存`);
  }

  if (!Number.isInteger(problem.targetHands) || problem.targetHands < 1) add('参考手数上限必须是正整数');
  if (problem.targetHands !== problem.referenceGroups.length) add('参考手数上限必须等于已验证参考分组数');
  if (!problem.explanation.includes('不代表已证明的全局最少手数')) add('反馈必须明确参考手数不等于已证明的最少手数');

  const covered = new Set<string>();
  for (const [groupIndex, group] of problem.referenceGroups.entries()) {
    if (group.cardIds.length < 1) {
      add(`参考第 ${groupIndex + 1} 手没有牌`);
      continue;
    }
    const groupCards: Card[] = [];
    for (const cardId of group.cardIds) {
      if (covered.has(cardId)) add(`参考分组重复使用实体牌 ${cardId}`);
      covered.add(cardId);
      const card = cardById.get(cardId);
      if (!card) add(`参考分组引用题面不存在的实体牌 ${cardId}`);
      else groupCards.push(card);
    }

    const wildIds = groupCards.filter((card) => isWildCard(card, problem.level)).map((card) => card.id as string);
    const declaredIds = new Set(group.wildAssignments.map((assignment) => assignment.cardId));
    if (wildIds.length !== declaredIds.size || wildIds.some((id) => !declaredIds.has(id))) {
      add(`参考第 ${groupIndex + 1} 手的逢人配替代声明不完整`);
    }

    for (const assignment of group.wildAssignments) {
      const card = cardById.get(assignment.cardId);
      if (!card || !isWildCard(card, problem.level)) {
        add(`参考第 ${groupIndex + 1} 手声明了非逢人配实体牌 ${assignment.cardId}`);
      } else if (assignment.natural !== (assignment.asRank === card.rank && assignment.asSuit === card.suit)) {
        add(`参考第 ${groupIndex + 1} 手的逢人配 natural 标记不一致`);
      }
    }

    const result = classifyHand(groupCards, problem.level, group.wildAssignments);
    const preferred = getPreferredPattern(result.patterns, problem.level);
    if (!result.valid || !result.patterns.some((pattern) => pattern.type === group.type && pattern.rulesetId === problem.rulesetId) || preferred?.type !== group.type) {
      add(`参考第 ${groupIndex + 1} 手不能由当前规则引擎识别为 ${group.type}${result.reason ? `：${result.reason}` : ''}`);
    }
  }

  for (const card of problem.cards) {
    if (card.id && !covered.has(card.id)) add(`参考分组漏掉实体牌 ${card.id}`);
  }
  if (covered.size !== problem.cards.length) add(`参考分组覆盖 ${covered.size} 张牌，应覆盖 ${problem.cards.length} 张`);

  return issues;
}

export function validateArrangeProblems(problems: ArrangeProblem[]): DataIssue[] {
  const issues = problems.flatMap(validateArrangeProblem);
  const seen = new Set<string>();
  for (const problem of problems) {
    if (seen.has(problem.id)) issues.push({ problemId: problem.id, message: `${problem.id}: 题目 ID 重复` });
    seen.add(problem.id);
  }
  return issues;
}
