import { applyGameAction, FINISH_NAMES, openingState, PARTNER, TURN_ORDER, validateGameAction } from './guandanGame';
import type { GameAction, TableGame } from './guandanGame';
import { canBeat, classifyHand, comparePatterns, getPreferredPattern, isWildCard } from './guandanRules';
import type { HandPattern, PatternType } from './guandanRules';
import { generatePlays, playSignature } from './moveGenerator';
import type { Play } from './moveGenerator';
import { describePattern, explainComparison } from './patternText';
import { adviceText, followsSaying, matchSayings, sceneText } from './sayings';
import type { SayingId } from './sayings';
import { canBombThenFinish, DANGER_CARDS, decideAction, isBombLike, planHand, smallestGift, threatOf, threatText } from './tableAI';
import type { Card } from '@/types/guandan';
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
    : classified.patterns, level);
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

/** 你的一次决定和教练（电脑玩家的规则）建议的对照。 */
export interface DecisionReview {
  index: number;
  /** 当时的局面，例如“轮到你领出”“上家出了 对子 9（剩 12 张）”。 */
  situation: string;
  /** 你出的牌；过牌时为空。 */
  actual?: Play;
  suggested?: Play;
  suggestedReason: string;
  agrees: boolean;
  /** 不一样时：两种走法之后手里各剩几手（按最少手数算）。 */
  impact?: string;
  /** 这一步出牌前你手里的牌，按当时的一种最少手数分法分好组。 */
  planBefore: Play[];
}

/** 出了这手（或过）之后，手里的牌最少还要几手出完、按那种分法还剩几个炸弹（含同花顺）。 */
function handsLeft(hand: Card[], play: Play | undefined, level: string): { hands: number; bombs: number } {
  const used = new Set((play?.cards ?? []).map((card) => card.id));
  const rest = hand.filter((card) => !used.has(card.id));
  const plan = rest.length === 0 ? [] : planHand(rest, level);
  return { hands: plan.length, bombs: plan.filter((item) => isBombLike(item.pattern)).length };
}

export interface OpeningReview {
  /** 起手牌的一种最少手数分法（求解器算出）。 */
  plan: Play[];
  text: string;
}

/** 你遇到的一次口诀场景和你实际的出法（口诀是经验，不算对错）。 */
export interface SayingReview {
  index: number;
  id: SayingId;
  situation: string;
  advice: string;
  /** 你出的牌；过牌时为空。 */
  actual?: Play;
  followed: boolean;
}

export interface DealReview {
  steps: ReviewStep[];
  notes: ReviewNote[];
  opening: OpeningReview;
  decisions: DecisionReview[];
  /** 全副的关键时刻：炸弹、出完、接风。 */
  moments: ReviewNote[];
  /** 口诀对照：只收能对照的场景（正好出完、“七张八张”不收）。 */
  sayings: SayingReview[];
  summary: string;
}

/** 起手牌讲解：能分成几手、炸弹和单牌各多少、逢人配怎么用。 */
export function describeOpening(hand: Card[], level: string): OpeningReview {
  const plan = planHand(hand, level);
  const bombs = plan.filter((play) => isBombLike(play.pattern)).length;
  const singles = plan.filter((play) => play.pattern.type === 'single').length;
  const wilds = hand.filter((card) => isWildCard(card, level)).length;
  const parts = [`起手 ${hand.length} 张，可以分成 ${plan.length} 手（一种最少手数的分法），`];
  parts.push(`其中炸弹 ${bombs} 个、单张 ${singles} 张。`);
  if (singles >= 5) parts.push('单张偏多：有机会领出时先把小单张走掉，A、级牌、王这些大单张留着抢回出牌权。');
  else if (bombs >= 2) parts.push('炸弹不少：关键时候可以大胆用炸弹抢出牌权，但别为了压一手小牌浪费。');
  else parts.push('牌型比较顺：照分好的组出，尽量少拆牌。');
  if (wilds > 0) parts.push(`你有 ${wilds} 张逢人配（红桃 ${level}），留着补炸弹、同花顺或顺子最值钱。`);
  return { plan, text: parts.join('') };
}

/** 牌型、大小一样，逢人配的用法也一样（花色不同的同点数牌算一样）。手数是否一样由调用方另算。 */
function samePlay(a: Play | undefined, b: Play | undefined): boolean {
  if (!a || !b) return !a && !b;
  const substitutions = (play: Play) => play.pattern.wildAssignments.filter((item) => !item.natural).length;
  const ranks = (play: Play) => play.cards.map((card) => card.rank).sort().join(',');
  return playSignature(a.pattern) === playSignature(b.pattern) && substitutions(a) === substitutions(b) && ranks(a) === ranks(b);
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
  after: GameState;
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
    return { step, before, after: state };
  });
  return { replayed, final: state };
}

/** 从开局按出牌记录重放到最后，得到应有的局面；记录走不通时抛错。 */
export function replayFinalState(game: TableGame, start: GameState = openingState(game)): GameState {
  return replay(game, start).final;
}

/** 只重放、不分析：每一步是谁、出了什么、是否领出。存档和种子对不上时抛错。 */
export function replayDeal(game: TableGame, start: GameState = openingState(game)): ReviewStep[] {
  return replay(game, start).replayed.map(({ step }) => step);
}

/**
 * 从种子重新开局，按记录逐步重放，标出你这一副里值得注意的地方（基础建议，仅供参考）：
 * 压了没出完的队友（下家快出完时不算）、队友只剩 1 张时没送单张（下家也剩 1 张时不算）、
 * 下家只剩 1 张时有别的牌型却出单张、对手快出完时能压却过、
 * 对手快出完时能用炸弹压却过且那个炸弹到最后也没用上，以及最后剩很多单牌。
 * “对手快出完”看的是不压就会拿到出牌权的人：出牌的对手，或者他已出完时接风的搭档。
 */
export function reviewDeal(game: TableGame, start: GameState = openingState(game)): DealReview {
  const level = game.level;
  const notes: (ReviewNote & { priority: number })[] = [];
  const note = (priority: number, index: number, text: string) => notes.push({ priority, index, text });
  /** 对手快出完、你选择过的那几手牌，以及当时对手剩几张。 */
  const passedThreats: { pattern: HandPattern; count: number }[] = [];
  const { replayed, final } = replay(game, start);
  const decisions: DecisionReview[] = [];
  const moments: ReviewNote[] = [];
  const sayings: SayingReview[] = [];

  for (const { step, before, after } of replayed) {
    const { index, play, leads, player } = step;
    const last = before.table.lastHand;
    const name = POSITION_NAMES[player];
    // 一圈结束后状态机不清空 lastValidPlayer，据此认出接风。
    const previousLeader = before.table.lastValidPlayer;
    if (!last && previousLeader && previousLeader !== player && before.players[previousLeader].isOut && PARTNER[previousLeader] === player) {
      moments.push({ index, text: `${POSITION_NAMES[previousLeader]}出完那一手没人压，${name}接风领出。` });
    }
    if (play && isBombLike(play.pattern)) {
      moments.push({ index, text: leads || !last?.pattern
        ? `${name}用 ${describePattern(play.pattern)} 领出。`
        : `${name}用 ${describePattern(play.pattern)} 压了${POSITION_NAMES[last.player]}的 ${describePattern(last.pattern)}。` });
    }
    if (after.players[player].isOut && !before.players[player].isOut) {
      moments.push({ index, text: `${name}出完，拿到${FINISH_NAMES[after.players[player].finishOrder]}。` });
    }
    if (player !== 'self') continue;

    const suggestion = decideAction(before, 'self');
    const situation = leads || !last?.pattern
      ? `轮到你领出（你剩 ${step.cardsBefore} 张）`
      : `${POSITION_NAMES[last.player]}出了 ${describePattern(last.pattern)}（${before.players[last.player].isOut ? '他已出完' : `他剩 ${before.players[last.player].cardCount} 张`}），你剩 ${step.cardsBefore} 张`;
    const hand = before.players.self.cards;
    const now = handsLeft(hand, undefined, level);
    const mine = handsLeft(hand, play, level);
    const coach = handsLeft(hand, suggestion.play, level);
    const agrees = samePlay(play, suggestion.play) && mine.hands === coach.hands && mine.bombs === coach.bombs;
    const outcome = (option: Play | undefined, left: { hands: number; bombs: number }) => {
      if (!option) return `过，手里不动，还是 ${now.hands} 手`;
      const extra = left.hands + 1 - now.hands;
      const lostBombs = now.bombs - left.bombs - (isBombLike(option.pattern) ? 1 : 0);
      const costs = [extra > 0 ? `拆开了组好的牌，多出 ${extra} 手` : '', lostBombs > 0 ? `拆掉了 ${lostBombs} 个炸弹` : ''].filter(Boolean);
      return `出完这手还剩 ${left.hands} 手${costs.length > 0 ? `（${costs.join('，')}）` : ''}`;
    };
    const impact = agrees ? undefined
      : `按最少手数算：出牌前你还要 ${now.hands} 手出完。你：${outcome(play, mine)}；照建议：${outcome(suggestion.play, coach)}。`;
    decisions.push({ index, situation, actual: play, suggested: suggestion.play, suggestedReason: suggestion.reason, agrees, impact, planBefore: planHand(hand, level) });
    for (const scene of matchSayings(before, 'self')) {
      const followed = followsSaying(scene, play, step.cardsBefore, level);
      if (followed === null) continue;
      sayings.push({ index, id: scene.id, situation: sceneText(before, scene), advice: adviceText(scene.advice), actual: play, followed });
    }

    const finishing = play && play.cards.length === step.cardsBefore;
    const teammate = before.players.teammate;
    const next = nextActive(before, 'self');
    const nextEnemyCount = next && next !== 'teammate' ? before.players[next].cardCount : Infinity;
    const enemies = (['enemy1', 'enemy2'] as PlayerPosition[]).filter((seat) => !before.players[seat].isOut);
    const enemyOne = enemies.filter((seat) => before.players[seat].cardCount === 1);
    const enemyTwo = enemies.filter((seat) => before.players[seat].cardCount === 2);
    const planBeforeSelf = planHand(hand, level);
    if (play && !finishing && last && !leads && last.player === 'teammate' && last.pattern && !teammate.isOut && nextEnemyCount > DANGER_CARDS) {
      note(1, index, `队友出了 ${describePattern(last.pattern)}，你又用 ${describePattern(play.pattern)} 压了队友${isBombLike(play.pattern) ? '，还用掉了炸弹' : ''}。队友的牌能管住时，一般让他走。`);
    }
    if (play && !finishing && leads && !teammate.isOut && teammate.cardCount === 1 && enemyOne.length === 0
      && play.pattern.type !== 'single' && smallestGift(hand, level, 'single', planBeforeSelf)) {
      note(2, index, `队友只剩 1 张时你领出了 ${describePattern(play.pattern)}。这时出一张小单张，队友就可能出完。`);
    }
    if (play && !finishing && leads && !teammate.isOut && teammate.cardCount === 2 && enemyTwo.length === 0
      && play.pattern.type !== 'pair' && play.pattern.type !== 'single' && smallestGift(hand, level, 'pair', planBeforeSelf)) {
      note(2, index, `队友只剩 2 张时你领出了 ${describePattern(play.pattern)}。这时出一手小对子，队友就可能出完。`);
    }
    const bombIds = new Set(planBeforeSelf.filter((item) => isBombLike(item.pattern)).flatMap((item) => item.cards.map((card) => card.id)));
    const nonBombHand = hand.filter((card) => !bombIds.has(card.id));
    if (play && !finishing && leads && enemyOne.length > 0 && play.pattern.type === 'single' && play.pattern.mainRank !== 'JK'
      && generatePlays(nonBombHand, level).some((option) => option.pattern.type !== 'single' && !isBombLike(option.pattern))) {
      const who = enemyOne.map((seat) => POSITION_NAMES[seat]).join('和');
      note(2, index, `${who}${enemyOne.length > 1 ? '都' : ''}只剩 1 张时你出了 ${describePattern(play.pattern)}，正好给他机会出完。能出别的牌型时，先别出单张。`);
    }
    if (play && !finishing && leads && enemyTwo.length > 0 && enemyOne.length === 0 && play.pattern.type === 'pair' && play.pattern.mainRank !== 'JK'
      && generatePlays(nonBombHand, level).some((option) => option.pattern.type !== 'pair' && !isBombLike(option.pattern))) {
      const who = enemyTwo.map((seat) => POSITION_NAMES[seat]).join('和');
      note(2, index, `${who}${enemyTwo.length > 1 ? '都' : ''}只剩 2 张时你出了 ${describePattern(play.pattern)}，正好给他机会出完。能出别的牌型时，先别出对子。`);
    }
    const threat = !play && last && last.player !== 'teammate' && last.pattern ? threatOf(before, last.player) : null;
    if (threat && last?.pattern && threat.count <= 7) {
      const skipFour = threat.count === 4 && !canBombThenFinish(hand, level, last.pattern);
      if (!skipFour) passedThreats.push({ pattern: last.pattern, count: threat.count });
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
  const agreed = decisions.filter((item) => item.agrees).length;
  const differ = decisions.length - agreed;
  const summary = decisions.length === 0
    ? '这一副你还没来得及出牌。'
    : `你一共做了 ${decisions.length} 次决定，${agreed} 次和教练建议一样${differ > 0 ? `，${differ} 次不一样——下面逐条对照，看看教练为什么那样出` : ''}。`;
  return {
    steps: replayed.map(({ step }) => step),
    notes: notes.slice(0, MAX_REVIEW_NOTES).sort((a, b) => a.index - b.index).map(({ index, text }) => ({ index, text })),
    opening: describeOpening(start.players.self.cards, level),
    decisions,
    moments,
    sayings,
    summary,
  };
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