import type { Card, CardRank } from '@/types/guandan';
import type { PlayerPosition } from '@/types/simulation';
import { POSITION_NAMES } from '@/types/simulation';
import { PARTNER, TURN_ORDER } from './guandanGame';
import type { DealResult } from './guandanGame';
import {
  cardText,
  MATCH_RULES,
  planTribute,
  returnCandidates,
  settleDeal,
  TEAM_NAMES,
  TEAM_OF,
  tributeCandidates,
} from './guandanMatch';
import type { MatchLevels, Team, TributePlan } from './guandanMatch';
import { createDeck, isWildCard, rankPower, STANDARD_RANKS } from './guandanRules';
import type { StandardRank } from './guandanRules';
import { createRng, pickOne, randomLevel, shuffle } from './random';
import type { Rng } from './random';
import type { ChoiceQuiz, QuizTier } from './quizTypes';

/** 整局判断题的局面，测试拿它用规则引擎重算答案。 */
export type MatchScenario =
  | { type: 'who' | 'double' | 'anti' | 'leader'; previous: DealResult; hands: Record<PlayerPosition, Card[]>; level: StandardRank }
  | { type: 'card' | 'return'; hand: Card[]; level: StandardRank }
  | { type: 'steps' | 'next' | 'passA'; previous: DealResult; levels: MatchLevels; playedFor: Team };

export interface MatchQuiz extends ChoiceQuiz {
  kind: 'tribute' | 'upgrade';
  scenario: MatchScenario;
}

export const ANTI_OPTIONS = ['抗贡，不用进贡', '要进贡'];
export const PASS_A_OPTIONS = ['过 A，整局获胜', '没过 A，下一副打 A', '没过 A，退回 2 重新打'];
const name = (position: PlayerPosition) => POSITION_NAMES[position];
const lastOf = (result: DealResult) => TURN_ORDER.find((position) => !result.order.slice(0, 3).includes(position)) as PlayerPosition;
const bigJokers = (cards: Card[]) => cards.filter((card) => card.rank === 'JK').length;

/** 名次说成一句话，如“下家头游、队友二游、上家三游、你末游”。 */
export function orderText(result: DealResult): string {
  const [first, second] = result.order;
  if (result.partnerFinish === 2) {
    const losers = TURN_ORDER.filter((position) => TEAM_OF[position] !== TEAM_OF[first]);
    return `${name(first)}头游、${name(second)}二游，${losers.map(name).join('和')}双下`;
  }
  return `${name(first)}头游、${name(result.order[1])}二游、${name(result.order[2])}三游、${name(lastOf(result))}末游`;
}

/** 随机一副的名次；双下为 true/false 时固定是否双下。 */
function randomResult(rng: Rng, doubleDown?: boolean): DealResult {
  const first = pickOne(rng, TURN_ORDER);
  const partner = PARTNER[first];
  const partnerFinish = doubleDown === undefined ? pickOne(rng, [2, 3, 4] as const) : doubleDown ? 2 : pickOne(rng, [3, 4] as const);
  const winners = TEAM_OF[first];
  if (partnerFinish === 2) return { order: [first, partner], winners, partnerFinish, summary: '' };
  const enemies = shuffle(rng, TURN_ORDER.filter((position) => TEAM_OF[position] !== winners));
  const middle = partnerFinish === 3 ? [enemies[0], partner] : enemies;
  return { order: [first, ...middle], winners, partnerFinish, summary: '' };
}

function dealHands(rng: Rng, size = 27): Record<PlayerPosition, Card[]> {
  const deck = shuffle(rng, createDeck());
  return Object.fromEntries(TURN_ORDER.map((position, index) => [position, deck.slice(index * size, (index + 1) * size)])) as Record<PlayerPosition, Card[]>;
}

/** 牌名：红桃级牌叫“红桃 X（配）”，其他级牌标“（级牌）”。 */
export function tributeLabel(card: Card, level: string): string {
  if (isWildCard(card, level)) return `红桃 ${level}（配）`;
  if (card.rank === 'JK') return '大王';
  if (card.rank === 'jk') return '小王';
  return card.rank === level ? `${level}（级牌）` : card.rank;
}

const power = (card: Card, level: string) => rankPower(card.rank as CardRank, level);

function quiz(
  kind: MatchQuiz['kind'],
  base: { seed: number; tier: QuizTier; level: StandardRank },
  prompt: string,
  correct: string,
  distractors: string[],
  rng: Rng,
  explanation: string,
  scenario: MatchScenario,
  groups: ChoiceQuiz['groups'] = [],
  keepOrder = false,
): MatchQuiz | null {
  const unique = [...new Set(distractors)].filter((option) => option !== correct);
  if (unique.length === 0) return null;
  const options = keepOrder ? [correct, ...unique] : shuffle(rng, [correct, ...unique.slice(0, 3)]);
  const ordered = keepOrder ? [...options].sort((a, b) => fixedOrder(a) - fixedOrder(b)) : options;
  return { kind, mode: 'choice', ...base, prompt, groups, options: ordered, correctIndex: ordered.indexOf(correct), explanation, scenario };
}

const FIXED = [...ANTI_OPTIONS, ...PASS_A_OPTIONS];
const fixedOrder = (option: string) => (FIXED.includes(option) ? FIXED.indexOf(option) : FIXED.length);

/** 这一副谁向谁进贡（单贡）。 */
function tributeWho(rng: Rng, base: Base): MatchQuiz | null {
  const previous = randomResult(rng, false);
  const hands = dealHands(rng);
  const plan = planTribute(previous, hands, base.level);
  if (plan.kind !== 'single') return null;
  const [first] = previous.order;
  const last = lastOf(previous);
  const give = (from: PlayerPosition, to: PlayerPosition) => `${name(from)}进贡给${name(to)}`;
  const correct = give(last, first);
  const distractors = [give(first, last), give(last, previous.order[1]), give(previous.order[2], first), give(last, PARTNER[last])];
  return quiz('tribute', base, `上一副：${orderText(previous)}。末游手里不到两张大王。这一副开打前，谁向谁进贡？`, correct, distractors, rng,
    `${name(last)}是末游、${name(first)}是头游，末游不到两张大王，所以${correct}；还贡后${name(last)}先出。`
      + `${PARTNER[last] === first ? '头游和末游是一队的也照样进贡。' : ''}${MATCH_RULES[3]}`,
    { type: 'who', previous, hands, level: base.level });
}

/** 双下：头游收到谁的贡牌。 */
function tributeDouble(rng: Rng, base: Base, wantTricky: boolean): MatchQuiz | null {
  const previous = randomResult(rng, true);
  const hands = dealHands(rng);
  const plan = planTribute(previous, hands, base.level);
  if (wantTricky && plan.kind !== 'anti' && !isTie(plan, base.level) && rng() < 0.7) return null;
  const [first] = previous.order;
  const losers = TURN_ORDER.filter((position) => TEAM_OF[position] !== TEAM_OF[first]);
  const describe = (position: PlayerPosition) => {
    const top = tributeCandidates(hands[position], base.level)[0];
    const jokers = bigJokers(hands[position]);
    return `${name(position)}手里最大的是${tributeLabel(top, base.level)}${top.rank === 'JK' ? `（${jokers} 张）` : ''}`;
  };
  const correct = plan.kind === 'anti' ? ANTI_OPTIONS[0] : `${name(plan.tributes.find((item) => item.to === first)!.from)}交的那张`;
  const distractors = [...losers.map((position) => `${name(position)}交的那张`), ANTI_OPTIONS[0]];
  return quiz('tribute', base,
    `上一副：${orderText(previous)}。这一副打 ${base.level}，${losers.map(describe).join('，')}（红桃 ${base.level} 不算）。头游（${name(first)}）收到谁的贡牌？`,
    correct, distractors, rng,
    isTie(plan, base.level)
      ? `两张一样大，就各自交给自己的上家。${name(first)}是${name(giverTo(plan, first))}的上家，所以收到${name(giverTo(plan, first))}交的那张。${plan.text}`
      : `${plan.text}${MATCH_RULES[4]}${plan.kind === 'anti' ? MATCH_RULES[5] : ''}`,
    { type: 'double', previous, hands, level: base.level });
}

const giverTo = (plan: TributePlan, receiver: PlayerPosition) => plan.tributes.find((item) => item.to === receiver)!.from;

function isTie(plan: TributePlan, level: string): boolean {
  return plan.kind === 'double' && power(plan.tributes[0].card, level) === power(plan.tributes[1].card, level);
}

/** 从同一副完整 108 张牌构造四家各 27 张手牌，并把指定数量的大王精准发给目标座位。 */
function dealWithBigJokers(rng: Rng, targets: [PlayerPosition, number][]): Record<PlayerPosition, Card[]> {
  const fullDeck = createDeck();
  const jokers = shuffle(rng, fullDeck.filter((card) => card.rank === 'JK'));
  const rest = shuffle(rng, fullDeck.filter((card) => card.rank !== 'JK'));
  const hands = Object.fromEntries(TURN_ORDER.map((position) => [position, [] as Card[]])) as Record<PlayerPosition, Card[]>;
  const targetSeats = new Set(targets.map(([position]) => position));
  for (const [position, count] of targets) {
    hands[position].push(...jokers.splice(0, count));
  }
  const others = TURN_ORDER.filter((position) => !targetSeats.has(position));
  for (const joker of jokers) hands[others[0]].push(joker);
  let cursor = 0;
  for (const position of TURN_ORDER) {
    const need = 27 - hands[position].length;
    hands[position].push(...rest.slice(cursor, cursor + need));
    cursor += need;
  }
  return hands;
}

/** 抗贡：给出大王张数，问要不要进贡。 */
function tributeAnti(rng: Rng, base: Base): MatchQuiz | null {
  const doubleDown = rng() < 0.6;
  const previous = randomResult(rng, doubleDown);
  const [first] = previous.order;
  const losers = doubleDown ? TURN_ORDER.filter((position) => TEAM_OF[position] !== TEAM_OF[first]) : [lastOf(previous)];
  const counts = doubleDown ? pickOne(rng, [[1, 1], [2, 0], [0, 1], [1, 0], [0, 2], [0, 0]]) : [pickOne(rng, [0, 1, 2, 2])];
  const hands = dealWithBigJokers(rng, losers.map((position, index) => [position, counts[index]]));
  const plan = planTribute(previous, hands, base.level);
  const holding = losers.map((position, index) => `${name(position)}有 ${counts[index]} 张大王`).join('，');
  const total = counts.reduce((sum, count) => sum + count, 0);
  const why = plan.kind === 'anti'
    ? plan.text
    : `${losers.map(name).join('和')}${doubleDown ? '合起来' : ''}只有 ${total} 张大王，不到两张，不能抗贡，要进贡。`;
  return quiz('tribute', base, `上一副：${orderText(previous)}。这一副发完牌，${holding}。要不要进贡？`,
    plan.kind === 'anti' ? ANTI_OPTIONS[0] : ANTI_OPTIONS[1], [...ANTI_OPTIONS], rng,
    `${why}${MATCH_RULES[5]}`, { type: 'anti', previous, hands, level: base.level }, [], true);
}

/** 你是末游：交哪一张。 */
function tributeCard(rng: Rng, base: Base, withWild: boolean): MatchQuiz | null {
  const deck = shuffle(rng, createDeck().filter((card) => (rng() < 0.75 ? card.rank !== 'JK' && card.rank !== 'jk' : true)));
  const hand = deck.slice(0, 12);
  // 两张大王就抗贡了，不该问交哪张。
  if (bigJokers(hand) >= 2) return null;
  if (withWild && !hand.some((card) => isWildCard(card, base.level))) {
    const wild = createDeck().find((card) => isWildCard(card, base.level) && !hand.some((item) => item.id === card.id))!;
    hand[0] = wild;
  }
  const candidates = tributeCandidates(hand, base.level);
  const correct = tributeLabel(candidates[0], base.level);
  const distractors = [...hand].sort((a, b) => power(b, base.level) - power(a, base.level)).map((card) => tributeLabel(card, base.level));
  const wild = hand.find((card) => isWildCard(card, base.level));
  if (wild) distractors.unshift(tributeLabel(wild, base.level));
  return quiz('tribute', base, `你上一副是末游，这一副打 ${base.level}。你手里是下面这些牌，要进贡哪一张？`, correct, distractors, rng,
    `要交手里单张最大的牌，红桃 ${base.level} 是逢人配，不能拿来进贡。所以交${correct}。${MATCH_RULES[3]}`,
    { type: 'card', hand, level: base.level }, [{ label: '你的牌', cards: hand }]);
}

const SMALL = new Set(['2', '3', '4', '5', '6', '7', '8', '9', '10']);

/** 进贡/抗贡后这一副谁先出牌。 */
function tributeLeader(rng: Rng, base: Base, mode: 'single' | 'double' | 'anti'): MatchQuiz | null {
  const doubleDown = mode === 'double' || (mode === 'anti' && rng() < 0.5);
  const previous = randomResult(rng, doubleDown);
  const [first] = previous.order;
  const losers = doubleDown ? TURN_ORDER.filter((position) => TEAM_OF[position] !== TEAM_OF[first]) : [lastOf(previous)];
  let hands: Record<PlayerPosition, Card[]>;
  if (mode === 'anti') {
    const counts = doubleDown ? pickOne(rng, [[1, 1], [2, 0], [0, 2]]) : [2];
    hands = dealWithBigJokers(rng, losers.map((position, index) => [position, counts[index]]));
    const plan = planTribute(previous, hands, base.level);
    if (plan.kind !== 'anti') return null;
    const holding = losers.map((position, index) => `${name(position)}有 ${counts[index]} 张大王`).join('，');
    const correct = name(plan.leader);
    const distractors = TURN_ORDER.map(name);
    return quiz('tribute', base,
      `上一副：${orderText(previous)}。这一副发完牌，${holding}，抗贡不用进贡。这一副由谁先出牌？`,
      correct, distractors, rng,
      `抗贡不用进贡，由上一副的头游（${correct}）先出。${MATCH_RULES[7]}`,
      { type: 'leader', previous, hands, level: base.level });
  }

  hands = dealHands(rng);
  const plan = planTribute(previous, hands, base.level);
  if (plan.kind !== mode) return null;
  const correct = name(plan.leader);
  const distractors = TURN_ORDER.map(name);
  if (mode === 'single') {
    return quiz('tribute', base,
      `上一副：${orderText(previous)}。末游手里不到两张大王，正常单贡。还贡后，这一副由谁先出牌？`,
      correct, distractors, rng,
      `单贡由进贡的人（末游${correct}）先出。${MATCH_RULES[7]}`,
      { type: 'leader', previous, hands, level: base.level });
  }
  const describe = (position: PlayerPosition) => {
    const top = tributeCandidates(hands[position], base.level)[0];
    return `${name(position)}手里最大的是${tributeLabel(top, base.level)}`;
  };
  const tie = isTie(plan, base.level);
  const explanation = tie
    ? `两张一样大，各自交给自己的上家。${correct}交给了头游（${name(first)}），所以还贡后由${correct}先出。${MATCH_RULES[7]}`
    : `${correct}交的牌更大，交给了头游（${name(first)}），所以还贡后由${correct}先出。${MATCH_RULES[7]}`;
  return quiz('tribute', base,
    `上一副：${orderText(previous)}。这一副打 ${base.level}，${losers.map(describe).join('，')}（红桃 ${base.level} 不算，也不足两张大王）。还贡后，这一副由谁先出牌？`,
    correct, distractors, rng, explanation,
    { type: 'leader', previous, hands, level: base.level });
}

/** 你收了贡牌：能还哪一张。 */
function tributeReturn(rng: Rng, base: Base, mode: 'plain' | 'level' | 'none'): MatchQuiz | null {
  const deck = shuffle(rng, createDeck());
  const big = deck.filter((card) => !SMALL.has(card.rank));
  const small = deck.filter((card) => SMALL.has(card.rank) && (mode !== 'level' || card.rank === base.level));
  if (mode === 'level' && !SMALL.has(base.level)) return null;
  const hand = mode === 'none' ? big.slice(0, 9) : [...big.slice(0, 8), ...small.slice(0, mode === 'level' ? 1 : 3)];
  const candidates = new Set(returnCandidates(hand, base.level).map((card) => card.id));
  const correctCard = pickOne(rng, hand.filter((card) => candidates.has(card.id)));
  const correct = cardText(correctCard);
  const wrong = shuffle(rng, hand.filter((card) => !candidates.has(card.id))).map(cardText)
    .filter((text) => !hand.some((card) => candidates.has(card.id) && cardText(card) === text));
  let why: string;
  if (mode === 'none') {
    const hasLevel = hand.some((card) => card.rank === base.level);
    const levelNote = !SMALL.has(base.level) && hasLevel
      ? base.level === 'A'
        ? '（这一副打 A，A 是级牌，比 K 还大、仅次于大小王）'
        : `（按这一副的牌力比，级牌 ${base.level} 比 A 还大）`
      : '';
    why = `你手里一张 2–10 都没有，只能还最小的一张${levelNote}：${correct}。`;
  } else {
    const tag = isWildCard(correctCard, base.level)
      ? `（它是红桃级牌“逢人配”，按规则牌面在 2–10 里同样能还，实战一般留着自己用）`
      : correctCard.rank === base.level
        ? `（它是级牌，但牌面是 ${base.level}，按规则一样能还）`
        : '';
    why = `还贡要还牌面 2–10 的牌，${correct}可以还${tag}；J、Q、K、A 和王都不行。`;
  }
  return quiz('tribute', base, `你上一副是头游，收到了末游的贡牌。这一副打 ${base.level}，你手里是下面这些牌，下面哪一张可以还回去？`, correct, wrong, rng,
    `${why}${MATCH_RULES[6]}`, { type: 'return', hand, level: base.level }, [{ label: '你的牌', cards: hand }]);
}

type Base = { seed: number; tier: QuizTier; level: StandardRank };

function randomLevels(rng: Rng, maxIndex: number): MatchLevels {
  const pick = () => STANDARD_RANKS[Math.floor(rng() * (maxIndex + 1))];
  return { us: pick(), them: pick() };
}

/** 这一副谁升几级（不到 A）。 */
function upgradeSteps(rng: Rng): MatchQuiz | null {
  const previous = randomResult(rng);
  const winners = previous.winners;
  const losers: Team = winners === 'us' ? 'them' : 'us';
  const levels = randomLevels(rng, STANDARD_RANKS.indexOf('9'));
  const playedFor = pickOne(rng, ['us', 'them'] as const);
  const settlement = settleDeal(levels, playedFor, previous);
  const level = levels[playedFor];
  const base: Base = { seed: 0, tier: 1, level };
  const correct = `${TEAM_NAMES[winners]}升 ${settlement.steps} 级`;
  const distractors = [1, 2, 3].map((steps) => `${TEAM_NAMES[winners]}升 ${steps} 级`).concat(`${TEAM_NAMES[losers]}升 ${settlement.steps} 级`);
  return quiz('upgrade', base, `你们队 ${levels.us} 级、对手 ${levels.them} 级，这一副打${TEAM_NAMES[playedFor]}的 ${level}。打完：${orderText(previous)}。谁升级、升几级？`,
    correct, distractors, rng, `${settlement.text}${MATCH_RULES[1]}`, { type: 'steps', previous, levels, playedFor });
}

/** 下一副打几。 */
function upgradeNext(rng: Rng, allowCap: boolean): MatchQuiz | null {
  const previous = randomResult(rng);
  const winners = previous.winners;
  const losers: Team = winners === 'us' ? 'them' : 'us';
  const levels = randomLevels(rng, STANDARD_RANKS.indexOf(allowCap ? 'K' : '9'));
  if (allowCap && STANDARD_RANKS.indexOf(levels[winners]) < STANDARD_RANKS.indexOf('Q') && rng() < 0.6) return null;
  const playedFor = pickOne(rng, ['us', 'them'] as const);
  const settlement = settleDeal(levels, playedFor, previous);
  const level = levels[playedFor];
  const beforeIndex = STANDARD_RANKS.indexOf(levels[winners]);
  const rankAt = (offset: number) => STANDARD_RANKS[Math.min(beforeIndex + offset, STANDARD_RANKS.length - 1)];
  const distractors = [rankAt(1), rankAt(2), rankAt(3), rankAt(4), levels[losers], STANDARD_RANKS[Math.min(STANDARD_RANKS.indexOf(levels[losers]) + settlement.steps, 12)]];
  if (allowCap) distractors.unshift('2');
  return quiz('upgrade', { seed: 0, tier: 1, level }, `你们队 ${levels.us} 级、对手 ${levels.them} 级，这一副打${TEAM_NAMES[playedFor]}的 ${level}。打完：${orderText(previous)}。下一副打几？`,
    settlement.nextLevel, distractors, rng, `${settlement.text}下一副打赢家这一队的级。${MATCH_RULES[1]}`, { type: 'next', previous, levels, playedFor });
}

/** 已经到 A：这一副算不算过 A。 */
function upgradePassA(rng: Rng, onOpponentLevel: boolean): MatchQuiz | null {
  const previous = randomResult(rng);
  const winners = previous.winners;
  const losers: Team = winners === 'us' ? 'them' : 'us';
  const other = STANDARD_RANKS[Math.floor(rng() * 12)];
  const levels = { [winners]: 'A', [losers]: other } as MatchLevels;
  const playedFor = onOpponentLevel ? losers : winners;
  const settlement = settleDeal(levels, playedFor, previous);
  const correct = settlement.passedA ? PASS_A_OPTIONS[0] : PASS_A_OPTIONS[1];
  return quiz('upgrade', { seed: 0, tier: 1, level: levels[playedFor] },
    `${TEAM_NAMES[winners]}已经打到 A，${TEAM_NAMES[losers]} ${other} 级。这一副打${TEAM_NAMES[playedFor]}的 ${levels[playedFor]}，打完：${orderText(previous)}。算不算过 A？`,
    correct, [...PASS_A_OPTIONS], rng, `${settlement.text}${MATCH_RULES[2]}`, { type: 'passA', previous, levels, playedFor }, [], true);
}

const MAX_ATTEMPTS = 200;

function build(seed: number, tier: QuizTier, kind: MatchQuiz['kind'], make: (rng: Rng) => MatchQuiz | null): MatchQuiz {
  const rng = createRng(Math.imul(seed, 0x2545f491) + (kind === 'tribute' ? 0x1b873593 : 0x68e31da4) + tier * 0x5bd1e995);
  for (let i = 0; i < MAX_ATTEMPTS; i += 1) {
    const made = make(rng);
    if (made && made.options.length >= 2 && made.correctIndex >= 0) return { ...made, seed, tier };
  }
  throw new Error('出题失败：多次尝试仍未得到合格题目');
}

const TRIBUTE_TYPES: Record<QuizTier, readonly string[]> = {
  1: ['who', 'who', 'card', 'return', 'leader-single', 'leader-anti'],
  2: ['who', 'card-wild', 'return', 'return-level', 'double', 'anti', 'leader-single', 'leader-double', 'leader-anti'],
  3: ['card-wild', 'return-level', 'return-none', 'double-tricky', 'double', 'anti', 'anti', 'leader-double', 'leader-anti'],
};

export function generateTributeQuiz(seed: number, tier: QuizTier): MatchQuiz {
  return build(seed, tier, 'tribute', (rng) => {
    const base: Base = { seed, tier, level: randomLevel(rng) };
    switch (pickOne(rng, TRIBUTE_TYPES[tier])) {
      case 'who': return tributeWho(rng, base);
      case 'card': return tributeCard(rng, base, false);
      case 'card-wild': return tributeCard(rng, base, true);
      case 'return': return tributeReturn(rng, base, 'plain');
      case 'return-level': return tributeReturn(rng, base, 'level');
      case 'return-none': return tributeReturn(rng, base, 'none');
      case 'double': return tributeDouble(rng, base, false);
      case 'double-tricky': return tributeDouble(rng, base, true);
      case 'leader-single': return tributeLeader(rng, base, 'single');
      case 'leader-double': return tributeLeader(rng, base, 'double');
      case 'leader-anti': return tributeLeader(rng, base, 'anti');
      default: return tributeAnti(rng, base);
    }
  });
}

const UPGRADE_TYPES: Record<QuizTier, readonly string[]> = {
  1: ['steps', 'steps', 'next'],
  2: ['steps', 'next', 'next-cap', 'passA'],
  3: ['next-cap', 'passA', 'passA-opponent', 'steps'],
};

export function generateUpgradeQuiz(seed: number, tier: QuizTier): MatchQuiz {
  return build(seed, tier, 'upgrade', (rng) => {
    switch (pickOne(rng, UPGRADE_TYPES[tier])) {
      case 'steps': return upgradeSteps(rng);
      case 'next': return upgradeNext(rng, false);
      case 'next-cap': return upgradeNext(rng, true);
      case 'passA': return upgradePassA(rng, false);
      default: return upgradePassA(rng, true);
    }
  });
}
