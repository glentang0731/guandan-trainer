import { applyGameAction, createTableGame, TURN_ORDER, validateGameAction } from './guandanGame';
import type { GameAction, TableGame } from './guandanGame';
import { canBeat, classifyHand, comparePatterns, getPreferredPattern } from './guandanRules';
import type { HandPattern, PatternType } from './guandanRules';
import { generatePlays, playSignature } from './moveGenerator';
import type { Play } from './moveGenerator';
import { describePattern, explainComparison } from './quiz';
import { DANGER_CARDS, isBombLike, planHand, threatOf, threatText } from './tableAI';
import type { GameState, PlayerPosition } from '@/types/simulation';
import { POSITION_NAMES } from '@/types/simulation';

/** 出牌被拒绝时，用人话说明为什么。合法时返回 null。 */
export function explainIllegal(state: GameState, action: GameAction): string | null {
  const validation = validateGameAction(state, 'self', action);
  if (validation.valid) return null;
  const leading = state.table.phase === 'playing' && state.table.currentPlayer === 'self' && !state.table.lastHand;
  if (action.type === 'pass') return leading ? '这一圈由你领出，领出不能过，随便出一手合法的牌。' : validation.reason;
  const hand = state.players.self.cards;
  const cards = action.cardIds.map((id) => hand.find((card) => card.id === id)).filter((card) => !!card);
  if (cards.length !== action.cardIds.length) return validation.reason;
  const level = state.table.level;
  const classified = classifyHand(cards, level, action.wildAssignments);
  if (!classified.valid) return `这 ${cards.length} 张不成牌型。${classified.reason ?? ''}`.trim();
  const previous = state.table.lastHand?.pattern;
  if (!previous) return validation.reason;
  const mine = getPreferredPattern(action.patternType
    ? classified.patterns.filter((pattern) => pattern.type === action.patternType)
    : classified.patterns);
  if (!mine) return validation.reason;
  const tie = comparePatterns(mine, previous, level) === 0 ? '一样大也压不住，必须比桌上的大。' : '';
  return `${describePattern(mine)} 压不住 ${describePattern(previous)}。${explainComparison(mine, previous, level)}${tie}`;
}

const GROUP_ORDER: PatternType[] = ['single', 'pair', 'triple', 'tripleWithPair', 'straight', 'consecutivePairs', 'plate', 'bomb', 'straightFlush', 'fourJokers'];

/** “现在能出什么”：按牌型分组列出全部合法出法（同样大小的出法只列一种）。 */
export function legalOptions(state: GameState): { type: PatternType; plays: Play[] }[] {
  const level = state.table.level;
  const last = state.table.lastHand;
  const previous = last && last.player !== 'self' ? last.pattern : undefined;
  const plays = generatePlays(state.players.self.cards, level, previous);
  const groups = new Map<PatternType, Play[]>();
  for (const play of plays) groups.set(play.pattern.type, [...(groups.get(play.pattern.type) ?? []), play]);
  return GROUP_ORDER.filter((type) => groups.has(type)).map((type) => ({ type, plays: groups.get(type)! }));
}

export interface ReviewStep {
  index: number;
  player: PlayerPosition;
  play?: Play;
  /** 出牌之前这个人手里剩几张。 */
  cardsBefore: number;
  /** 这一步是否开始新的一圈（领出）。 */
  leads: boolean;
}

export interface ReviewNote {
  index: number;
  text: string;
}

export interface DealReview {
  steps: ReviewStep[];
  notes: ReviewNote[];
}

function nextActive(state: GameState, position: PlayerPosition): PlayerPosition | null {
  const start = TURN_ORDER.indexOf(position);
  for (let step = 1; step < TURN_ORDER.length; step += 1) {
    const candidate = TURN_ORDER[(start + step) % TURN_ORDER.length];
    if (!state.players[candidate].isOut) return candidate;
  }
  return null;
}

function toAction(entry: GameState['history'][number]): GameAction {
  if (entry.action === 'pass') return { type: 'pass' };
  return {
    type: 'play',
    cardIds: (entry.cards ?? []).map((card) => card.id ?? ''),
    patternType: entry.pattern?.type,
    wildAssignments: entry.pattern?.wildAssignments,
  };
}

/** 复盘最多标几处。 */
export const MAX_REVIEW_NOTES = 3;

interface ReplayedStep {
  step: ReviewStep;
  before: GameState;
}

function replay(game: TableGame, start: GameState): { replayed: ReplayedStep[]; final: GameState } {
  let state = start;
  const replayed = game.state.history.map((entry, index) => {
    const before = state;
    const last = before.table.lastHand;
    const play = entry.cards && entry.pattern ? { cards: entry.cards, pattern: entry.pattern } : undefined;
    const step = { index, player: entry.player, play, cardsBefore: before.players[entry.player].cardCount, leads: !last || last.player === entry.player };
    const result = applyGameAction(before, entry.player, toAction(entry));
    if (!result.valid) throw new Error(`复盘重放第 ${index + 1} 步失败：${result.reason}`);
    state = result.state;
    return { step, before };
  });
  return { replayed, final: state };
}

/** 只重放、不分析：每一步是谁、出了什么、是否领出。存档和种子对不上时抛错。 */
export function replayDeal(game: TableGame, start: GameState = createTableGame(game.seed).state): ReviewStep[] {
  return replay(game, start).replayed.map(({ step }) => step);
}

/**
 * 从种子重新开局，按记录逐步重放，标出你这一副里值得注意的地方（基础建议，仅供参考）：
 * 压了没出完的队友（下家快出完时不算）、队友只剩 1 张时没送单张（下家也剩 1 张时不算）、
 * 下家只剩 1 张时有别的牌型却出单张、对手快出完时能压却过、
 * 对手快出完时能用炸弹压却过且那个炸弹到最后也没用上，以及最后剩很多单牌。
 * “对手快出完”看的是不压就会拿到出牌权的人：出牌的对手，或者他已出完时接风的搭档。
 */
export function reviewDeal(game: TableGame, start: GameState = createTableGame(game.seed).state): DealReview {
  const level = game.level;
  const notes: (ReviewNote & { priority: number })[] = [];
  const note = (priority: number, index: number, text: string) => notes.push({ priority, index, text });
  /** 对手快出完、你选择过的那几手牌，以及当时对手剩几张。 */
  const passedThreats: { pattern: HandPattern; count: number }[] = [];
  const { replayed, final } = replay(game, start);

  for (const { step, before } of replayed) {
    if (step.player !== 'self') continue;
    const { index, play, leads } = step;
    const last = before.table.lastHand;
    const finishing = play && play.cards.length === step.cardsBefore;
    const teammate = before.players.teammate;
    const next = nextActive(before, 'self');
    const nextEnemyCount = next && next !== 'teammate' ? before.players[next].cardCount : Infinity;
    if (play && !finishing && last && !leads && last.player === 'teammate' && last.pattern && !teammate.isOut && nextEnemyCount > DANGER_CARDS) {
      note(1, index, `队友出了 ${describePattern(last.pattern)}，你又用 ${describePattern(play.pattern)} 压了队友${isBombLike(play.pattern) ? '，还用掉了炸弹' : ''}。队友的牌能管住时，一般让他走。`);
    }
    if (play && !finishing && leads && !teammate.isOut && teammate.cardCount === 1 && nextEnemyCount !== 1 && play.pattern.type !== 'single') {
      note(2, index, `队友只剩 1 张时你领出了 ${describePattern(play.pattern)}。这时出一张小单张，队友就可能出完。`);
    }
    if (play && !finishing && leads && next && nextEnemyCount === 1 && play.pattern.type === 'single' && play.pattern.mainRank !== 'JK'
      && generatePlays(before.players.self.cards, level).some((option) => option.pattern.type !== 'single' && !isBombLike(option.pattern))) {
      note(2, index, `${POSITION_NAMES[next]}只剩 1 张时你出了 ${describePattern(play.pattern)}，正好给他机会出完。能出别的牌型时，先别出单张。`);
    }
    const threat = !play && last && last.player !== 'teammate' && last.pattern ? threatOf(before, last.player) : null;
    if (threat && last?.pattern && threat.count <= DANGER_CARDS) {
      passedThreats.push({ pattern: last.pattern, count: threat.count });
      const beating = generatePlays(before.players.self.cards, level, last.pattern).sort((a, b) => Number(isBombLike(a.pattern)) - Number(isBombLike(b.pattern)));
      if (beating.length > 0 && threat.count <= 2) {
        const orBomb = !isBombLike(beating[0].pattern) && beating.some((option) => isBombLike(option.pattern)) ? '或炸弹' : '';
        note(1, index, `${threatText(threat)}，你能用 ${describePattern(beating[0].pattern)}${orBomb} 压却过了。对手快出完时要拦。`);
      }
    }
  }

  const self = final.players.self;
  if (self.cards.length > 0) {
    const plan = planHand(self.cards, level);
    const lastIndex = game.state.history.length - 1;
    // 结束时手里的牌当时都在手里：现在还凑得出压得住那手牌的炸弹，就说明当时确实有炸弹没用。
    const missed = new Map<string, { play: Play; count: number }>();
    for (const item of passedThreats) {
      const bomb = generatePlays(self.cards, level, item.pattern).find((option) => isBombLike(option.pattern));
      if (!bomb) continue;
      const key = playSignature(bomb.pattern);
      missed.set(key, { play: bomb, count: Math.min(item.count, missed.get(key)?.count ?? Infinity) });
    }
    if (missed.size > 0) {
      const list = [...missed.values()];
      const missedAt = Math.min(...list.map((item) => item.count));
      note(1, lastIndex, `对手只剩 ${missedAt} 张时你能用炸弹压却过了，结果这副结束时 ${list.map((item) => describePattern(item.play.pattern)).join('、')} 还在手里没用上。炸弹留到最后等于白留，对手快出完时就该用。`);
    }
    const singles = plan.filter((play) => play.pattern.type === 'single').length;
    if (singles >= 3) {
      note(3, lastIndex, `这副结束时你手里还有 ${singles} 张单牌走不掉。理牌时尽量把小单牌组进顺子、三带二，有机会领出时先出小单张。`);
    }
  }

  notes.sort((a, b) => a.priority - b.priority || a.index - b.index);
  return { steps: replayed.map(({ step }) => step), notes: notes.slice(0, MAX_REVIEW_NOTES).sort((a, b) => a.index - b.index).map(({ index, text }) => ({ index, text })) };
}

/**
 * 选中的牌有几种合法出法（逢人配可以当不同的牌时，让使用者选一种）。
 * 牌型、主点数、顶张都相同的读法牌力完全一样，只列一种。
 */
export function playChoices(state: GameState, cardIds: string[]): HandPattern[] {
  const hand = state.players.self.cards;
  const cards = cardIds.map((id) => hand.find((card) => card.id === id)).filter((card) => !!card);
  if (cards.length === 0 || cards.length !== cardIds.length) return [];
  const level = state.table.level;
  const last = state.table.lastHand;
  const previous = last && last.player !== 'self' ? last.pattern : undefined;
  const seen = new Set<string>();
  return classifyHand(cards, level).patterns.filter((pattern) => {
    if (previous && !canBeat(pattern, previous, level)) return false;
    const key = `${pattern.type}|${pattern.mainRank ?? ''}|${pattern.sequenceHigh ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}