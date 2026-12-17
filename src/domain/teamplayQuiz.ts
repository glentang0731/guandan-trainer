import type { Card, CardRank } from '@/types/guandan';
import type { GameState, PlayerPosition } from '@/types/simulation';
import { POSITION_NAMES } from '@/types/simulation';
import { TURN_ORDER } from './guandanGame';
import { cardText, returnCandidates } from './guandanMatch';
import { canBeat, classifyHand, createDeck, isWildCard, rankPower, RULESET_ID } from './guandanRules';
import type { PatternType } from './guandanRules';
import { generatePlays } from './moveGenerator';
import type { Play } from './moveGenerator';
import { createRng, pickOne, randomInt, randomLevel, shuffle } from './random';
import type { Rng } from './random';
import type { ChoiceQuiz, QuizTier } from './quizTypes';
import { describePattern, describeWild } from './patternText';
import { BLOCK_NEXT_CARDS, blockPlay, chooseReturnCard, decideAction, isBombLike, isFormalLastFallback, planHand } from './tableAI';
import {
  bestPlayForSignature,
  checkReturn,
  extraHands,
  flawDetail,
  leastExtraHands,
  flawsOf,
  flawText,
  outsideCanBeat,
  returnFlaws,
  TEAMPLAY_CATEGORIES,
  TEAMPLAY_TAKEAWAYS,
} from './teamplay';
import type { FlawId, ReturnCheck, TeamplayCategory } from './teamplay';

/**
 * 配合判断题：按种子摆一个实体牌不重复、张数对得上的局面，选项都是合法出法。
 * 对的选项就是教练（tableAI）在这个局面给的那一手，且没有“明显不行”的理由；错的选项每个都至少有一条。
 * 与 quiz.ts、tableAI.ts、teamplay.ts 有运行时循环引用：模块顶层不能调用它们的函数。
 */

export type TeamplayBand = 'return' | 'split-wait' | 'split-stop' | 'split-free' | 'teammate-hold' | 'teammate-gift' | 'teammate-gift-pair' | 'block' | 'jiefeng';

/** 每个分段对应的最低短课版本（与 lessons.ts 的 addedIn 对齐，防止补课前提前出新分段题）。 */
export const TEAMPLAY_BAND_SINCE: Record<TeamplayBand, number> = {
  return: 1,
  'split-wait': 1,
  'split-stop': 1,
  'split-free': 1,
  'teammate-hold': 1,
  'teammate-gift': 1,
  'teammate-gift-pair': 3,
  block: 2,
  jiefeng: 2,
};

export interface TeamplayQuiz extends ChoiceQuiz {
  kind: 'teamplay';
  category: TeamplayCategory;
  band: TeamplayBand;
  /** 出牌类题目的完整局面（轮到 self），测试拿它重算答案。 */
  state?: GameState;
  /** 出牌类题目每个选项对应的出法；“过”为 null。 */
  optionPlays?: (Play | null)[];
  /** 还贡题：你的手牌（收贡后）和每个选项对应的牌。 */
  hand?: Card[];
  optionCards?: Card[];
}

type Seat = Exclude<PlayerPosition, 'self'>;
const ENEMIES: Seat[] = ['enemy1', 'enemy2'];
export const PASS_OPTION = '过';
const MAX_OPTIONS: Record<QuizTier, number> = { 1: 3, 2: 4, 3: 4 };
/** 各类出题的分段；挑战档与进阶档同样的分段，手牌更多。 */
export const TEAMPLAY_BANDS: Record<TeamplayCategory, Record<QuizTier, readonly TeamplayBand[]>> = {
  return: { 1: ['return'], 2: ['return'], 3: ['return'] },
  split: { 1: ['split-wait', 'split-stop'], 2: ['split-wait', 'split-stop', 'split-free'], 3: ['split-wait', 'split-stop', 'split-free'] },
  teammate: {
    1: ['teammate-hold', 'teammate-gift', 'teammate-gift-pair'],
    2: ['teammate-hold', 'teammate-gift', 'teammate-gift-pair'],
    3: ['teammate-hold', 'teammate-gift', 'teammate-gift-pair'],
  },
  block: { 1: ['block'], 2: ['block'], 3: ['block'] },
  jiefeng: { 1: ['jiefeng'], 2: ['jiefeng'], 3: ['jiefeng'] },
};

function handSize(rng: Rng, tier: QuizTier): number {
  if (tier === 1) return 6 + randomInt(rng, 4);
  if (tier === 2) return 10 + randomInt(rng, 5);
  return 13 + randomInt(rng, 5);
}

const between = (rng: Rng, low: number, high: number) => low + randomInt(rng, high - low + 1);

function take(pool: Card[], count: number): Card[] {
  return pool.splice(0, count);
}

interface Setup {
  level: string;
  hands: Record<PlayerPosition, Card[]>;
  last?: { player: Seat; play: Play };
  /** 队友刚出完、没人压，你接风领出（队友的手牌传空数组）。 */
  jiefeng?: boolean;
}

/** 轮到你的局面：上一手是谁出的、后面的人都过了。 */
function makeState({ level, hands, last, jiefeng }: Setup): GameState {
  const history: GameState['history'] = [];
  let passCount = 0;
  if (last) {
    history.push({ player: last.player, action: 'play', cards: last.play.cards, pattern: last.play.pattern });
    for (const seat of TURN_ORDER.slice(TURN_ORDER.indexOf(last.player) + 1)) {
      if (hands[seat].length === 0) continue;
      history.push({ player: seat, action: 'pass' });
      passCount += 1;
    }
  }
  let finish = 0;
  const players = Object.fromEntries(TURN_ORDER.map((position) => {
    const out = hands[position].length === 0;
    return [position, {
      position,
      name: POSITION_NAMES[position],
      cards: hands[position],
      cardCount: hands[position].length,
      isOut: out,
      finishOrder: out ? (finish += 1) : 0,
    }];
  })) as GameState['players'];
  const lastHand = last ? { cards: last.play.cards, player: last.player, type: last.play.pattern.type, pattern: last.play.pattern } : null;
  return {
    players,
    table: {
      phase: 'playing',
      rulesetId: RULESET_ID,
      currentPlayer: 'self',
      lastHand,
      lastValidPlayer: last ? last.player : jiefeng ? 'teammate' : 'self',
      roundStarter: last ? last.player : 'self',
      passCount,
      level,
    },
    history,
    selfIndex: 0,
  };
}

function seatCount(state: GameState, seat: PlayerPosition): string {
  const player = state.players[seat];
  if (player.isOut) return `${POSITION_NAMES[seat]}已出完`;
  const tag = player.cardCount === 1 ? '（报单）' : player.cardCount === 2 ? '（报双）' : '';
  return `${POSITION_NAMES[seat]} ${player.cardCount} 张${tag}`;
}

export function countsLine(state: GameState): string {
  return (['enemy1', 'teammate', 'enemy2'] as PlayerPosition[]).map((seat) => seatCount(state, seat)).join('，');
}

/** 三带二写明带哪一对，用了逢人配的写明当作哪张；级牌和单出的逢人配要标出来，不然看不出它比 A 大。 */
export function playLabel(play: Play, level: string): string {
  const { pattern } = play;
  const wild = describeWild(pattern);
  const sameRankType = ['single', 'pair', 'triple', 'tripleWithPair'].includes(pattern.type);
  const levelTag = pattern.type === 'single' && isWildCard(play.cards[0], level) ? '（配）' : sameRankType && pattern.mainRank === level ? '（级牌）' : '';
  if (pattern.type !== 'tripleWithPair') return `${describePattern(pattern)}${levelTag}${wild}`;
  const asRank = new Map(pattern.wildAssignments.map((item) => [item.cardId, item.asRank as string]));
  const pairRank = play.cards.map((card) => asRank.get(card.id ?? '') ?? card.rank).find((rank) => rank !== pattern.mainRank);
  return `三带二（三张 ${pattern.mainRank}${levelTag} 带一对 ${pairRank}）${wild}`;
}

function optionText(play: Play | null, following: boolean, level: string): string {
  if (!play) return PASS_OPTION;
  return following ? `用 ${playLabel(play, level)} 压` : `出 ${playLabel(play, level)}`;
}

function flawLines(state: GameState, plays: (Play | null)[], labels: string[], correct: number): string[] {
  return plays.flatMap((play, index) => {
    if (index === correct) return [];
    const flaws = flawsOf(state, 'self', play ?? undefined);
    const reasons = flaws.map((flaw) => flawText(flaw, flawDetail(state, 'self', play ?? undefined, flaw)));
    return [`「${labels[index]}」不行：${reasons.join('；')}。`];
  });
}

const sameLabel = (a: Play | null, b: Play | null, level: string) => !!a && !!b && playLabel(a, level) === playLabel(b, level);

/** 把对的一手和几手错的拼成一道题；错的必须每个都有“不行的理由”，对的必须没有。 */
function playQuiz(
  rng: Rng,
  base: { seed: number; tier: QuizTier; category: TeamplayCategory; band: TeamplayBand },
  state: GameState,
  correct: Play | null,
  wrong: (Play | null)[],
  prompt: string,
  takeaway: string,
  reason: string,
  groups: ChoiceQuiz['groups'],
): TeamplayQuiz | null {
  if (flawsOf(state, 'self', correct ?? undefined).length > 0) return null;
  const following = !!state.table.lastHand && state.table.lastHand.player !== 'self';
  const { level } = state.table;
  const picked: (Play | null)[] = [];
  const self = state.players.self.cards;
  for (const raw of wrong) {
    if (picked.length >= MAX_OPTIONS[base.tier] - 1) break;
    const play = raw ? bestPlayForSignature(self, raw, level).play : null;
    if (sameLabel(play, correct, level) || picked.some((item) => (item === null && play === null) || sameLabel(item, play, level))) continue;
    if (flawsOf(state, 'self', play ?? undefined).length === 0) continue;
    picked.push(play);
  }
  if (picked.length === 0) return null;
  const plays = shuffle(rng, [correct, ...picked]);
  const options = plays.map((play) => optionText(play, following, level));
  if (new Set(options).size !== options.length) return null;
  const correctIndex = plays.indexOf(correct);
  return {
    kind: 'teamplay',
    mode: 'choice',
    seed: base.seed,
    tier: base.tier,
    level: state.table.level as TeamplayQuiz['level'],
    category: base.category,
    band: base.band,
    prompt,
    groups,
    options,
    correctIndex,
    explanation: [`按教练思路：${reason}`, ...flawLines(state, plays, options, correctIndex)].join('\n'),
    takeaway,
    state,
    optionPlays: plays,
  };
}

function tableGroup(state: GameState): ChoiceQuiz['groups'] {
  const last = state.table.lastHand;
  if (!last?.pattern) return [];
  return [{ label: `${POSITION_NAMES[last.player]}出的牌`, cards: last.cards, pattern: last.pattern }];
}

function handGroup(state: GameState): ChoiceQuiz['groups'][number] {
  return { label: `你的手牌（${state.players.self.cardCount} 张）`, cards: state.players.self.cards };
}

const FOLLOW_TYPES: PatternType[] = ['single', 'pair', 'pair', 'triple', 'tripleWithPair', 'straight'];

/** 从没发出去的牌里挑一手对方出的牌：按牌力排在中间一段，不太大也不太小。 */
function tablePlay(rng: Rng, pool: Card[], level: string, type: PatternType): Play | null {
  const candidates = generatePlays(take(pool, 24), level).filter((play) => play.pattern.type === type && !isBombLike(play.pattern));
  if (candidates.length === 0) return null;
  const low = Math.floor(candidates.length / 4);
  const high = Math.max(low + 1, Math.ceil((candidates.length * 3) / 4));
  return candidates[low + randomInt(rng, high - low)];
}

function buildSplit(rng: Rng, seed: number, tier: QuizTier, band: TeamplayBand): TeamplayQuiz | null {
  const level = randomLevel(rng);
  const pool = shuffle(rng, createDeck());
  const self = take(pool, handSize(rng, tier));
  const leader = pickOne(rng, ENEMIES);
  const other: Seat = leader === 'enemy1' ? 'enemy2' : 'enemy1';
  const threat = band === 'split-wait' ? between(rng, 10, 18) : band === 'split-stop' ? between(rng, 1, 2) : between(rng, 3, 18);
  const counts: Record<Seat, number> = { [leader]: threat, [other]: between(rng, 3, 18), teammate: between(rng, 3, 18) } as Record<Seat, number>;
  const hands = { self, enemy1: take(pool, counts.enemy1), teammate: take(pool, counts.teammate), enemy2: take(pool, counts.enemy2) };
  const play = tablePlay(rng, pool, level, pickOne(rng, FOLLOW_TYPES));
  if (!play) return null;
  const state = makeState({ level, hands, last: { player: leader, play } });
  if (blockPlay(state, 'self')) return null;

  const beats = generatePlays(self, level, play.pattern);
  const normal = beats.filter((item) => !isBombLike(item.pattern));
  const bombs = beats.filter((item) => isBombLike(item.pattern));
  if (normal.length === 0 || beats.some((item) => item.cards.length === self.length)) return null;
  const plan = planHand(self, level);
  if (plan.some((item) => !isBombLike(item.pattern) && canBeat(item.pattern, play.pattern!, level))) return null;
  const decision = decideAction(state, 'self');

  let correct: Play | null;
  let wrong: (Play | null)[];
  if (band === 'split-wait') {
    if (decision.play || normal.some((item) => leastExtraHands(self, item, level) < 1)) return null;
    correct = null;
    const room = MAX_OPTIONS[tier] - 1 - (bombs.length > 0 ? 1 : 0);
    wrong = [...normal.slice(0, 1), ...shuffle(rng, normal.slice(1)).slice(0, room - 1), ...bombs.slice(0, 1)];
  } else if (band === 'split-stop') {
    if (!decision.play || isBombLike(decision.play.pattern)) return null;
    correct = decision.play;
    wrong = [null];
  } else {
    if (!decision.play || isBombLike(decision.play.pattern) || extraHands(self, decision.play, level) > 0) return null;
    const used = new Set(decision.play.cards.map((card) => card.id));
    const bombsIn = (cards: Card[]) => planHand(cards, level).filter((item) => isBombLike(item.pattern)).length;
    if (bombsIn(self.filter((card) => !used.has(card.id))) < bombsIn(self)) return null;
    correct = decision.play;
    wrong = shuffle(rng, normal.filter((item) => leastExtraHands(self, item, level) >= 1));
  }
  const situation = `${POSITION_NAMES[leader]}出了 ${playLabel(play, level)}${leader === 'enemy1' ? '，队友和上家都过了' : ''}。你手里组好的牌里没有能直接压的普通牌`;
  return playQuiz(rng, { seed, tier, category: 'split', band }, state, correct, wrong,
    `${countsLine(state)}。${situation}。按教练思路，这一手怎么打？`,
    TEAMPLAY_TAKEAWAYS.split, decision.reason, [...tableGroup(state), handGroup(state)]);
}

function buildTeammate(rng: Rng, seed: number, tier: QuizTier, band: TeamplayBand): TeamplayQuiz | null {
  const level = randomLevel(rng);
  const pool = shuffle(rng, createDeck());
  const self = take(pool, handSize(rng, tier));

  if (band === 'teammate-hold') {
    const counts = { enemy1: between(rng, 7, 18), teammate: between(rng, 3, 15), enemy2: between(rng, 3, 18) };
    const hands = { self, enemy1: take(pool, counts.enemy1), teammate: take(pool, counts.teammate), enemy2: take(pool, counts.enemy2) };
    const play = tablePlay(rng, pool, level, pickOne(rng, FOLLOW_TYPES));
    if (!play) return null;
    const state = makeState({ level, hands, last: { player: 'teammate', play } });
    const beats = generatePlays(self, level, play.pattern);
    const normal = beats.filter((item) => !isBombLike(item.pattern));
    if (normal.length === 0 || beats.some((item) => item.cards.length === self.length)) return null;
    const decision = decideAction(state, 'self');
    if (decision.play) return null;
    const bombs = beats.filter((item) => isBombLike(item.pattern));
    const wrong = [...shuffle(rng, normal).slice(0, MAX_OPTIONS[tier] - 1 - (bombs.length > 0 ? 1 : 0)), ...bombs.slice(0, 1)];
    return playQuiz(rng, { seed, tier, category: 'teammate', band }, state, null, wrong,
      `${countsLine(state)}。队友出了 ${playLabel(play, level)}（他还没出完），上家过了。按教练思路，压不压？`,
      TEAMPLAY_TAKEAWAYS.teammateHold, decision.reason, [...tableGroup(state), handGroup(state)]);
  }

  if (band === 'teammate-gift-pair') {
    const counts = { enemy1: between(rng, 3, 18), teammate: 2, enemy2: between(rng, 3, 18) };
    const hands = { self, enemy1: take(pool, counts.enemy1), teammate: take(pool, counts.teammate), enemy2: take(pool, counts.enemy2) };
    const state = makeState({ level, hands });
    const decision = decideAction(state, 'self');
    if (!decision.play || decision.play.pattern.type !== 'pair' || !decision.reason.includes('送他走')) return null;
    const plays = generatePlays(self, level).filter((item) => item.cards.length < self.length);
    const bigPairs = plays.filter((item) => item.pattern.type === 'pair').reverse();
    const bigHands = shuffle(rng, plays.filter((item) => item.cards.length >= 3));
    const byType: Play[] = [];
    for (const item of bigHands) if (!byType.some((chosen) => chosen.pattern.type === item.pattern.type)) byType.push(item);
    const wrong = [...bigPairs.slice(0, 1), ...byType];
    return playQuiz(rng, { seed, tier, category: 'teammate', band }, state, decision.play, wrong,
      `${countsLine(state)}。轮到你领出。按教练思路，出哪一手？`,
      TEAMPLAY_TAKEAWAYS.teammateGiftPair, decision.reason, [handGroup(state)]);
  }

  const counts = { enemy1: between(rng, 2, 18), teammate: 1, enemy2: between(rng, 3, 18) };
  const hands = { self, enemy1: take(pool, counts.enemy1), teammate: take(pool, counts.teammate), enemy2: take(pool, counts.enemy2) };
  const state = makeState({ level, hands });
  const decision = decideAction(state, 'self');
  if (!decision.play || decision.play.pattern.type !== 'single') return null;
  const plays = generatePlays(self, level).filter((item) => item.cards.length < self.length);
  const bigSingles = plays.filter((item) => item.pattern.type === 'single').reverse();
  const others = shuffle(rng, plays.filter((item) => item.pattern.type !== 'single'));
  const byType: Play[] = [];
  for (const item of others) if (!byType.some((chosen) => chosen.pattern.type === item.pattern.type)) byType.push(item);
  const wrong = [...bigSingles.slice(0, 1), ...byType];
  return playQuiz(rng, { seed, tier, category: 'teammate', band }, state, decision.play, wrong,
    `${countsLine(state)}。轮到你领出。按教练思路，出哪一手？`,
    TEAMPLAY_TAKEAWAYS.teammateGift, decision.reason, [handGroup(state)]);
}

const SMALL_RANK = /^(10|[2-9])$/;

/** 从没发出去的牌里抽上家出的小单张或小对子（2–10，不是级牌）。 */
function smallTablePlay(rng: Rng, pool: Card[], level: string, type: 'single' | 'pair'): Play | null {
  const need = type === 'single' ? 1 : 2;
  const byRank = new Map<string, Card[]>();
  for (const card of pool) {
    if (card.suit === null || !SMALL_RANK.test(card.rank) || card.rank === level) continue;
    byRank.set(card.rank, [...(byRank.get(card.rank) ?? []), card]);
  }
  const ranks = [...byRank.keys()].filter((rank) => byRank.get(rank)!.length >= need);
  if (ranks.length === 0) return null;
  const cards = byRank.get(pickOne(rng, ranks))!.slice(0, need);
  const used = new Set(cards.map((card) => card.id));
  pool.splice(0, pool.length, ...pool.filter((card) => !used.has(card.id)));
  const pattern = classifyHand(cards, level).patterns.find((item) => item.type === type);
  return pattern ? { cards, pattern } : null;
}

function buildBlock(rng: Rng, seed: number, tier: QuizTier): TeamplayQuiz | null {
  const level = randomLevel(rng);
  const pool = shuffle(rng, createDeck());
  const self = take(pool, handSize(rng, tier));
  const play = smallTablePlay(rng, pool, level, pickOne(rng, ['single', 'single', 'pair'] as const));
  if (!play) return null;
  const counts = { enemy1: between(rng, 1, BLOCK_NEXT_CARDS), teammate: between(rng, 3, 18), enemy2: between(rng, 3, 18) };
  const hands = { self, enemy1: take(pool, counts.enemy1), teammate: take(pool, counts.teammate), enemy2: take(pool, counts.enemy2) };
  const state = makeState({ level, hands, last: { player: 'enemy2', play } });
  const block = blockPlay(state, 'self');
  const decision = decideAction(state, 'self');
  const ids = (item: Play) => item.cards.map((card) => card.id).sort().join(',');
  if (!block || !decision.play || ids(decision.play) !== ids(block)) return null;

  const aPower = rankPower('A', level);
  const small = generatePlays(self, level, play.pattern)
    .filter((item) => item.pattern.type === play.pattern.type && rankPower(item.pattern.mainRank as CardRank, level) < aPower);
  if (small.length === 0) return null;
  const wrong = [small[0], ...(counts.enemy1 <= 2 ? [null] : []), ...shuffle(rng, small.slice(1))];
  return playQuiz(rng, { seed, tier, category: 'block', band: 'block' }, state, decision.play, wrong,
    `${countsLine(state)}。上家出了 ${playLabel(play, level)}，轮到你。按教练思路，这一手怎么打？`,
    TEAMPLAY_TAKEAWAYS.block, decision.reason, [...tableGroup(state), handGroup(state)]);
}

function buildJiefeng(rng: Rng, seed: number, tier: QuizTier): TeamplayQuiz | null {
  const level = randomLevel(rng);
  const pool = shuffle(rng, createDeck());
  const self = take(pool, handSize(rng, tier));
  const hands = { self, enemy1: take(pool, between(rng, 1, 15)), teammate: [], enemy2: take(pool, between(rng, 3, 15)) };
  const state = makeState({ level, hands, jiefeng: true });
  const decision = decideAction(state, 'self');
  if (!decision.play || decision.play.cards.length === self.length) return null;
  // 接风题跳过“只能出单张/对子且外面仍压得住”的纯被迫兜底局，保持题面教学重点清晰。
  if (isFormalLastFallback(state, 'self', decision.play) && outsideCanBeat(self, decision.play, level)) return null;
  const plays = generatePlays(self, level).filter((item) => item.cards.length < self.length);
  const bombs = plays.filter((item) => isBombLike(item.pattern));
  const byType: Play[] = [];
  for (const item of shuffle(rng, plays.filter((option) => !isBombLike(option.pattern)))) {
    if (!byType.some((chosen) => chosen.pattern.type === item.pattern.type)) byType.push(item);
  }
  return playQuiz(rng, { seed, tier, category: 'jiefeng', band: 'jiefeng' }, state, decision.play, [...bombs.slice(0, 1), ...byType],
    `${countsLine(state)}。队友最后一手下家、上家都没压，轮到你接风领出。按教练思路，出哪一手？`,
    TEAMPLAY_TAKEAWAYS.jiefeng, `队友已经出完，你一个人对两家。${decision.reason}`, [handGroup(state)]);
}

/** 还贡选项的牌名：红桃级牌写“（配）”，其他级牌写“（级牌）”。 */
export function returnLabel(card: Card, level: string): string {
  if (isWildCard(card, level)) return `${cardText(card)}（配）`;
  return card.rank === level ? `${cardText(card)}（级牌）` : cardText(card);
}

export const RETURN_HAND_SIZE = 28;

function buildReturn(rng: Rng, seed: number, tier: QuizTier): TeamplayQuiz | null {
  const level = randomLevel(rng);
  const hand = shuffle(rng, createDeck()).slice(0, RETURN_HAND_SIZE);
  const candidates = returnCandidates(hand, level);
  if (!candidates.some((card) => /^(10|[2-9])$/.test(card.rank))) return null;
  const { card: correct, reason } = chooseReturnCard(hand, level);
  if (isWildCard(correct, level) || correct.rank === level) return null;
  if (!planHand(hand, level).some((play) => play.cards.length === 1 && play.cards[0].id === correct.id)) return null;

  const checks = new Map<string, ReturnCheck>();
  const correctCheck = checkReturn(hand, level, correct);
  if (!correctCheck.clean) return null;
  checks.set(correct.id ?? '', correctCheck);

  const correctLabel = returnLabel(correct, level);
  const byLabel = new Map<string, Card>();
  for (const card of candidates) {
    const label = returnLabel(card, level);
    if (label !== correctLabel && !byLabel.has(label)) byLabel.set(label, card);
  }
  const unique = [...byLabel.values()];
  const ordered = [
    ...(tier >= 2 ? unique.filter((card) => isWildCard(card, level)) : []),
    ...shuffle(rng, unique.filter((card) => !isWildCard(card, level))),
  ];
  const wrong: Card[] = [];
  for (const card of ordered) {
    if (wrong.length >= MAX_OPTIONS[tier] - 1) break;
    checks.set(card.id ?? '', checkReturn(hand, level, card));
    if (returnFlaws(hand, level, card, checks).length > 0) wrong.push(card);
  }
  if (wrong.length === 0) return null;
  const cards = shuffle(rng, [correct, ...wrong]);
  const options = cards.map((card) => `还 ${returnLabel(card, level)}`);
  const cleanHands = checks.get(correct.id ?? '')!.handsAfter;
  const lines = cards.flatMap((card, index) => {
    if (card === correct) return [];
    const check = checks.get(card.id ?? '')!;
    const reasons = returnFlaws(hand, level, card, checks).map((flaw: FlawId) =>
      flawText(flaw, { handsAfter: check.handsAfter, cleanHands, bombsLost: check.bombsLost }));
    return [`「${options[index]}」不行：${reasons.join('；')}。`];
  });
  return {
    kind: 'teamplay',
    mode: 'choice',
    seed,
    tier,
    level,
    category: 'return',
    band: 'return',
    prompt: `你收了进贡，手里 ${RETURN_HAND_SIZE} 张，要还一张 2–10 的牌给进贡的人。按教练思路，还哪张？`,
    groups: [{ label: `你的手牌（${RETURN_HAND_SIZE} 张）`, cards: hand }],
    options,
    correctIndex: cards.indexOf(correct),
    explanation: [`按教练思路：${reason}还掉后剩下的牌按一种最少手数的分法要 ${cleanHands} 手。`, ...lines].join('\n'),
    takeaway: TEAMPLAY_TAKEAWAYS.return,
    hand,
    optionCards: cards,
  };
}

const BUILDERS: Record<TeamplayCategory, (rng: Rng, seed: number, tier: QuizTier, band: TeamplayBand) => TeamplayQuiz | null> = {
  return: buildReturn,
  split: buildSplit,
  teammate: buildTeammate,
  block: buildBlock,
  jiefeng: buildJiefeng,
};

const MAX_ATTEMPTS = 600;

const quizRng = (seed: number, tier: QuizTier) => createRng(Math.imul(seed, 0x2c1b3c6d) + 0x1b873593 + tier * 0x165667b1);

/** 不指定类别时这个种子出哪一类（每日训练按已学短课挑种子用，不用真的出题）。 */
export function teamplayCategoryOf(seed: number, tier: QuizTier): TeamplayCategory {
  return pickOne(quizRng(seed, tier), TEAMPLAY_CATEGORIES);
}

/** 这个种子对应的首选分段（每日训练按短课版本精确判断新分段是否解锁用）。 */
export function teamplayBandOf(seed: number, tier: QuizTier, category?: TeamplayCategory): TeamplayBand {
  const rng = quizRng(seed, tier);
  const natural = pickOne(rng, TEAMPLAY_CATEGORIES);
  const chosen = category ?? natural;
  return pickOne(rng, TEAMPLAY_BANDS[chosen][tier]);
}

/** 返回出题尝试的分段顺序：首选分段排第一，回退只允许版本门槛不高于首选分段的分段，绝不越级回退到未学新版分段。 */
export function allowedFallbackBands(bands: readonly TeamplayBand[], first: TeamplayBand): TeamplayBand[] {
  const cap = TEAMPLAY_BAND_SINCE[first];
  return [
    first,
    ...bands
      .filter((item) => item !== first && TEAMPLAY_BAND_SINCE[item] <= cap)
      .sort((a, b) => TEAMPLAY_BAND_SINCE[a] - TEAMPLAY_BAND_SINCE[b]),
  ];
}

/**
 * category 不传时按种子选一类（每日训练、复习都这样调，种子能原样重现）；传了类别时，种子本来就出这一类的话出的是同一道题。
 * 分段先定，避免好出的分段挤掉难出的；这一段实在出不来只在版本门槛不高于首选分段的同类分段里回退，绝不越级。
 */
export function generateTeamplayQuiz(seed: number, tier: QuizTier, category?: TeamplayCategory): TeamplayQuiz {
  const rng = quizRng(seed, tier);
  const natural = pickOne(rng, TEAMPLAY_CATEGORIES);
  const chosen = category ?? natural;
  const bands = TEAMPLAY_BANDS[chosen][tier];
  const first = pickOne(rng, bands);
  for (const band of allowedFallbackBands(bands, first)) {
    for (let i = 0; i < MAX_ATTEMPTS; i += 1) {
      const quiz = BUILDERS[chosen](rng, seed, tier, band);
      if (quiz && quiz.correctIndex >= 0) return quiz;
    }
  }
  throw new Error(`出题失败：配合判断题 ${chosen} 多次尝试仍未得到合格题目`);
}
