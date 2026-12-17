import type { Card } from '@/types/guandan';
import type { GameState, PlayerPosition } from '@/types/simulation';
import { POSITION_NAMES } from '@/types/simulation';
import { createDeck, isWildCard, RULESET_ID, STANDARD_RANKS } from './guandanRules';
import type { PatternType, StandardRank } from './guandanRules';
import { TURN_ORDER } from './guandanGame';
import { generatePlays } from './moveGenerator';
import type { Play } from './moveGenerator';
import { createRng, pickOne, randomInt, randomLevel, shuffle } from './random';
import type { Rng } from './random';
import type { ChoiceQuiz, QuizTier } from './quizTypes';
import { describePattern, describeWild } from './patternText';
import { adviceText, followsSaying, getSaying, isSmallSingle, matchSayings, sceneText, smallSingleCount } from './sayings';
import type { SayingAdvice, SayingId, SayingScene } from './sayings';
import { isBombLike, planHand } from './tableAI';

/**
 * 口诀题：只问“认不认得出场景、记不记得口诀怎么说”，不判这手牌打得好不好。
 * 与 sayings.ts、quiz.ts、tableAI.ts 有运行时循环引用：模块顶层不能调用它们的函数。
 */

export type SayingBranch =
  | 'bomb5not4-5' | 'bomb5not4-4' | 'lead5pair' | 'six-lead' | 'six-follow' | 'lead78'
  | 'bomb7not8-7' | 'bomb7not8-8' | 'lead9' | 'lead10' | 'unclearPair' | 'jokerSingle-joker' | 'jokerSingle-none'
  | 'smallSingles' | 'firstStraight' | 'partner' | 'lastOne' | 'lastTwo';

export interface SayingQuiz extends ChoiceQuiz {
  kind: 'saying';
  saying: SayingId;
  branch: SayingBranch;
  /** 进阶、挑战档：出题用的完整局面，测试拿它重算答案。 */
  state?: GameState;
  /** 挑战档：每个选项对应的出法；“过”为 null。 */
  optionPlays?: (Play | null)[];
}

interface BranchSpec {
  saying: SayingId;
  advice: SayingAdvice;
  /** 领出看对手剩几张；跟牌看出牌那家（或接风的人）剩几张。 */
  count?: number;
  follow?: boolean;
}

const BRANCHES: Record<SayingBranch, BranchSpec> = {
  'bomb5not4-5': { saying: 'bomb5not4', advice: { kind: 'stop' }, count: 5, follow: true },
  'bomb5not4-4': { saying: 'bomb5not4', advice: { kind: 'holdBomb' }, count: 4, follow: true },
  lead5pair: { saying: 'lead5pair', advice: { kind: 'lead', types: ['pair'] }, count: 5 },
  'six-lead': { saying: 'six', advice: { kind: 'lead', types: ['triple', 'tripleWithPair'] }, count: 6 },
  'six-follow': { saying: 'six', advice: { kind: 'stop' }, count: 6, follow: true },
  lead78: { saying: 'lead78', advice: { kind: 'free' } },
  'bomb7not8-7': { saying: 'bomb7not8', advice: { kind: 'stop' }, count: 7, follow: true },
  'bomb7not8-8': { saying: 'bomb7not8', advice: { kind: 'holdBomb' }, count: 8, follow: true },
  lead9: { saying: 'lead9single10pair', advice: { kind: 'lead', types: ['single'] }, count: 9 },
  lead10: { saying: 'lead9single10pair', advice: { kind: 'lead', types: ['pair'] }, count: 10 },
  unclearPair: { saying: 'unclearPair', advice: { kind: 'lead', types: ['pair'] } },
  'jokerSingle-joker': { saying: 'jokerSingle', advice: { kind: 'lead', types: ['single'], smallOnly: true } },
  'jokerSingle-none': { saying: 'jokerSingle', advice: { kind: 'lead', types: ['tripleWithPair'] } },
  smallSingles: { saying: 'smallSingles', advice: { kind: 'lead', types: ['single'], smallOnly: true } },
  firstStraight: { saying: 'firstStraight', advice: { kind: 'stop' }, follow: true },
  partner: { saying: 'partner', advice: { kind: 'pass' }, follow: true },
  lastOne: { saying: 'lastOneTwo', advice: { kind: 'avoid', types: ['single'] }, count: 1 },
  lastTwo: { saying: 'lastOneTwo', advice: { kind: 'avoid', types: ['pair'] }, count: 2 },
};

/** 入门档每个分支都出；进阶、挑战档不出两条开局口诀（同时触发、说法相反）和“七张八张”（没有可对照的建议）。 */
export const SAYING_BRANCHES: Record<QuizTier, readonly SayingBranch[]> = {
  1: Object.keys(BRANCHES) as SayingBranch[],
  2: (Object.keys(BRANCHES) as SayingBranch[]).filter((branch) => !['lead78', 'unclearPair', 'jokerSingle-joker', 'jokerSingle-none'].includes(branch)),
  3: (Object.keys(BRANCHES) as SayingBranch[]).filter((branch) => !['lead78', 'unclearPair', 'jokerSingle-joker', 'jokerSingle-none'].includes(branch)),
};

export const LEAD_OPTIONS = ['单张', '对子', '三带二', '顺子'];
export const SMALL_SINGLE_OPTIONS = ['小单张', '对子', '三带二', '顺子'];
export const SIX_OPTIONS = ['单张', '对子', '三张或三带二', '顺子'];
export const BOMB_OPTIONS = ['用炸弹压', '不用炸弹，先过'];
export const FREE_OPTIONS = ['照常出三带二、顺子就行', '要特意改出对子', '要特意改出单张', '要特意改出三张'];
export const PASS_OPTION = '过';

function optionsFor(advice: SayingAdvice): string[] {
  if (advice.kind === 'lead' && advice.smallOnly) return SMALL_SINGLE_OPTIONS;
  if (advice.kind === 'lead' && advice.types.includes('triple')) return SIX_OPTIONS;
  if (advice.kind === 'lead' || advice.kind === 'avoid') return LEAD_OPTIONS;
  if (advice.kind === 'free') return FREE_OPTIONS;
  return BOMB_OPTIONS;
}

function answerFor(advice: SayingAdvice): string {
  switch (advice.kind) {
    case 'lead':
      if (advice.smallOnly) return SMALL_SINGLE_OPTIONS[0];
      if (advice.types.includes('triple')) return SIX_OPTIONS[2];
      return { single: '单张', pair: '对子', tripleWithPair: '三带二' }[advice.types[0] as 'single' | 'pair' | 'tripleWithPair'];
    case 'avoid': return advice.types[0] === 'single' ? '单张' : '对子';
    case 'stop': return BOMB_OPTIONS[0];
    case 'free': return FREE_OPTIONS[0];
    default: return BOMB_OPTIONS[1];
  }
}

function questionFor(advice: SayingAdvice): string {
  if (advice.kind === 'lead') return '先出哪种牌型？';
  if (advice.kind === 'avoid') return '先别出哪种牌型？';
  if (advice.kind === 'free') return '哪种说法对？';
  return '炸不炸？';
}

/** 分行写，答题反馈按行显示。 */
function explain(saying: SayingId, lead: string, note = ''): string {
  const { name, meaning, why, except } = getSaying(saying);
  return [lead, `口诀“${name}”：${meaning}`, `为什么：${why}`, `别照搬：${except}`, note].filter(Boolean).join('\n');
}

type Seat = Exclude<PlayerPosition, 'self'>;
const ENEMIES: Seat[] = ['enemy1', 'enemy2'];
const remaining = (count: number) => `${count <= 6 ? '只剩' : '还剩'} ${count} 张`;

function introSituation(rng: Rng, branch: SayingBranch): string {
  const seat = POSITION_NAMES[pickOne(rng, ENEMIES)];
  const spec = BRANCHES[branch];
  const bombOnly = '，你只有炸弹压得住';
  switch (branch) {
    case 'lead78': return `${seat}${remaining(pickOne(rng, [7, 8]))}，轮到你领出`;
    case 'unclearPair': return '刚开局，各家的牌路还看不出来，轮到你领出';
    case 'jokerSingle-joker': return '刚开局，你手里有王，轮到你领出';
    case 'jokerSingle-none': return '刚开局，你手里没有王，轮到你领出';
    case 'smallSingles': return `你手里有 ${2 + randomInt(rng, 3)} 张小单张，对手都还剩不少牌，轮到你领出`;
    case 'firstStraight': return `${seat}出了这一副对手的第一手顺子，你没有更大的顺子${bombOnly}`;
    case 'partner': return `队友出了一手牌（他还没出完），下家还剩不少牌${bombOnly}`;
    default:
      return spec.follow
        ? `${seat}出了一手牌，出完${remaining(spec.count!)}${bombOnly}`
        : `${seat}${remaining(spec.count!)}，轮到你领出`;
  }
}

function choice(rng: Rng, base: Omit<SayingQuiz, 'mode' | 'correctIndex' | 'options'>, options: string[], correct: string): SayingQuiz {
  const shuffled = shuffle(rng, options);
  return { ...base, mode: 'choice', options: shuffled, correctIndex: shuffled.indexOf(correct) };
}

function introQuiz(rng: Rng, seed: number, branch: SayingBranch): SayingQuiz {
  const spec = BRANCHES[branch];
  const { name } = getSaying(spec.saying);
  return choice(rng, {
    kind: 'saying', seed, tier: 1, level: randomLevel(rng), saying: spec.saying, branch,
    prompt: `口诀“${name}”：${introSituation(rng, branch)}。按这条口诀，${questionFor(spec.advice)}`,
    groups: [],
    explanation: explain(spec.saying, `按口诀：${adviceText(spec.advice)}。`),
  }, optionsFor(spec.advice), answerFor(spec.advice));
}

/** 进阶、挑战档里让人分心的张数：不在任何口诀的张数里。 */
const NEUTRAL_COUNTS = [3, 4, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
/** 跟牌时另一家对手的张数（与跟牌口诀无关，避开 1、2 免得让人想到“报单报双”）。 */
const OTHER_COUNTS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

function take(pool: Card[], count: number): Card[] {
  return pool.splice(0, count);
}

interface Built {
  state: GameState;
  scene: SayingScene;
  level: StandardRank;
}

/** 按分支造一个轮到你的局面：实体牌不重复、张数对得上；只采用恰好命中这一条口诀（这一个分支）的局面。 */
function buildScene(rng: Rng, branch: SayingBranch): Built | null {
  const spec = BRANCHES[branch];
  const level = randomLevel(rng);
  const pool = shuffle(rng, createDeck());
  const handSize = 10 + randomInt(rng, 5);
  let me: Card[] = [];
  if (spec.follow) {
    const rank = pickOne(rng, STANDARD_RANKS) as StandardRank;
    const natural = pool.filter((card) => card.rank === rank && !isWildCard(card, level)).slice(0, 4 + (rng() < 0.25 ? 1 : 0));
    const used = new Set(natural.map((card) => card.id));
    pool.splice(0, pool.length, ...pool.filter((card) => !used.has(card.id)));
    me = [...natural, ...take(pool, handSize - natural.length)];
  } else {
    me = take(pool, handSize);
  }

  const counts: Record<Seat, number> = { enemy1: 0, enemy2: 0, teammate: 3 + randomInt(rng, 18) };
  let player: Seat = 'teammate';
  if (branch === 'partner') {
    counts.enemy1 = 7 + randomInt(rng, 12);
    counts.enemy2 = pickOne(rng, OTHER_COUNTS);
  } else if (spec.follow) {
    // “拦住他”的题只让下家出牌：队友已经过了，不会出现“队友在你后面还能管”的例外。
    player = spec.advice.kind === 'stop' ? 'enemy1' : pickOne(rng, ENEMIES);
    const other = player === 'enemy1' ? 'enemy2' : 'enemy1';
    const count = spec.count ?? pickOne(rng, [9, 10, 11, 12, 13, 14, 15]);
    if (branch !== 'firstStraight' && rng() < 0.2) {
      counts[player] = 0;
      counts[other] = count;
    } else {
      counts[player] = count;
      counts[other] = pickOne(rng, OTHER_COUNTS);
    }
  } else {
    const seat = pickOne(rng, ENEMIES);
    const other = seat === 'enemy1' ? 'enemy2' : 'enemy1';
    counts[seat] = spec.count ?? pickOne(rng, NEUTRAL_COUNTS);
    counts[other] = spec.count && rng() < 0.2 ? spec.count : pickOne(rng, NEUTRAL_COUNTS);
  }

  const hands = {
    self: me,
    enemy1: take(pool, counts.enemy1),
    teammate: take(pool, counts.teammate),
    enemy2: take(pool, counts.enemy2),
  };
  const earlier = take(pool, 1);
  const history: GameState['history'] = [{ player: 'self', action: 'play', cards: earlier, pattern: generatePlays(earlier, level)[0]?.pattern }];

  let lastHand: GameState['table']['lastHand'] = null;
  let passCount = 0;
  if (spec.follow) {
    const type: PatternType = branch === 'firstStraight' ? 'straight' : pickOne(rng, ['single', 'pair', 'pair', 'triple', 'tripleWithPair'] as PatternType[]);
    const candidates = generatePlays(pool, level).filter((play) => play.pattern.type === type);
    if (candidates.length === 0) return null;
    const table = candidates[candidates.length - 1 - randomInt(rng, Math.min(3, candidates.length))];
    lastHand = { cards: table.cards, player, type: table.pattern.type, pattern: table.pattern };
    history.push({ player, action: 'play', cards: table.cards, pattern: table.pattern });
    for (const seat of TURN_ORDER.slice(TURN_ORDER.indexOf(player) + 1)) {
      if (hands[seat].length === 0) continue;
      history.push({ player: seat, action: 'pass' });
      passCount += 1;
    }
  }

  const players = Object.fromEntries((Object.keys(hands) as PlayerPosition[]).map((position) => [position, {
    position,
    name: POSITION_NAMES[position],
    cards: hands[position],
    cardCount: hands[position].length,
    isOut: hands[position].length === 0,
    finishOrder: hands[position].length === 0 ? 1 : 0,
  }])) as GameState['players'];
  const state: GameState = {
    players,
    table: {
      phase: 'playing',
      rulesetId: RULESET_ID,
      currentPlayer: 'self',
      lastHand,
      lastValidPlayer: lastHand ? player : 'self',
      roundStarter: lastHand ? player : 'self',
      passCount,
      level,
    },
    history,
    selfIndex: 0,
  };

  const scenes = matchSayings(state, 'self');
  if (scenes.length !== 1) return null;
  const [scene] = scenes;
  if (scene.id !== spec.saying || JSON.stringify(scene.advice) !== JSON.stringify(spec.advice)) return null;
  if (spec.follow && !scene.onlyBomb) return null;
  return { state, scene, level };
}

function countsLine(state: GameState): string {
  return (['enemy1', 'teammate', 'enemy2'] as PlayerPosition[])
    .map((seat) => `${POSITION_NAMES[seat]}${state.players[seat].isOut ? '已出完' : remaining(state.players[seat].cardCount)}`)
    .join('，');
}

function situation(state: GameState, scene: SayingScene): string {
  if (state.table.lastHand) {
    const teammatePassed = scene.id !== 'partner' && state.history.some((entry) => entry.player === 'teammate' && entry.action === 'pass');
    const note = scene.id === 'partner' ? `。下家${remaining(state.players.enemy1.cardCount)}` : teammatePassed ? '。队友已经过了' : '';
    return `${sceneText(state, scene)}${note}`;
  }
  const small = scene.id === 'smallSingles' ? `，你手里有 ${smallSingleCount(state.players.self.cards, state.table.level)} 张小单张` : '';
  return `${countsLine(state)}。轮到你领出${small}`;
}

/** 挑战档选项：三带二写明带哪一对，用了逢人配的写明当作哪张。 */
function optionLabel(play: Play): string {
  const { pattern } = play;
  const wild = describeWild(pattern);
  if (pattern.type !== 'tripleWithPair') return `${describePattern(pattern)}${wild}`;
  const asRank = new Map(pattern.wildAssignments.map((item) => [item.cardId, item.asRank as string]));
  const pairRank = play.cards.map((card) => asRank.get(card.id ?? '') ?? card.rank).find((rank) => rank !== pattern.mainRank);
  return `三带二（三张 ${pattern.mainRank} 带一对 ${pairRank}）${wild}`;
}

function sceneQuiz(rng: Rng, seed: number, tier: 2 | 3, branch: SayingBranch): SayingQuiz | null {
  const built = buildScene(rng, branch);
  if (!built) return null;
  const { state, scene, level } = built;
  const spec = BRANCHES[branch];
  const hand = state.players.self.cards;
  const lead = `这是“${getSaying(spec.saying).name}”的场景（${sceneText(state, scene)}）。按口诀：${adviceText(scene.advice)}。`;
  const base = { kind: 'saying' as const, seed, tier, level, saying: spec.saying, branch, state };
  const tableGroup = state.table.lastHand?.pattern
    ? [{ label: `桌上：${optionLabel({ cards: state.table.lastHand.cards, pattern: state.table.lastHand.pattern })}`, cards: state.table.lastHand.cards, pattern: state.table.lastHand.pattern }]
    : [];

  if (tier === 2) {
    return choice(rng, { ...base, prompt: `${situation(state, scene)}。按口诀，${questionFor(scene.advice)}`, groups: tableGroup, explanation: explain(spec.saying, lead) },
      optionsFor(scene.advice), answerFor(scene.advice));
  }

  const groups = [...tableGroup, { label: '你的手牌', cards: hand }];
  if (spec.follow) {
    const bomb = generatePlays(hand, level, state.table.lastHand!.pattern).filter((play) => isBombLike(play.pattern))[0];
    const pairs = shuffle(rng, [
      { play: null as Play | null, label: PASS_OPTION },
      { play: bomb as Play | null, label: `用 ${optionLabel(bomb)} 压` },
    ]);
    const plays = pairs.map((item) => item.play);
    const options = pairs.map((item) => item.label);
    const correct = plays.findIndex((play) => followsSaying(scene, play ?? undefined, hand.length, level) === true);
    return { ...base, mode: 'choice', prompt: `${situation(state, scene)}。按口诀，过还是用炸弹压？`, groups, options, correctIndex: correct, optionPlays: plays, explanation: explain(spec.saying, lead) };
  }

  const avoid = scene.advice.kind === 'avoid';
  const plan = planHand(hand, level);
  const bombIds = new Set(plan.filter((play) => isBombLike(play.pattern)).flatMap((play) => play.cards.map((card) => card.id)));
  const loose = hand.filter((card) => !bombIds.has(card.id));
  const loosePlays = generatePlays(loose, level);
  // 分法为了少几手拆掉的炸弹，选项里也可能被拆；这种手牌不出挑战题。
  if (loosePlays.some((play) => isBombLike(play.pattern))) return null;
  const all = loosePlays.filter((play) => play.cards.length < hand.length);
  const follows = (play: Play) => followsSaying(scene, play, hand.length, level) === true;
  const smallSingleIds = new Set(plan.filter((play) => isSmallSingle(play, level)).flatMap((play) => play.cards.map((card) => card.id)));
  const targets = scene.advice.kind === 'lead' && scene.advice.smallOnly
    ? plan.filter((play) => smallSingleIds.has(play.cards[0].id))
    : all.filter((play) => (avoid ? !follows(play) && play.pattern.mainRank !== 'JK' : follows(play)));
  if (targets.length === 0) return null;
  const target = pickOne(rng, targets);
  const usedTypes = new Set<PatternType>([target.pattern.type]);
  const others: Play[] = [];
  for (const play of shuffle(rng, all)) {
    if (usedTypes.has(play.pattern.type) || (avoid ? !follows(play) : follows(play))) continue;
    if (scene.advice.kind === 'lead' && scene.advice.types.includes(play.pattern.type)) continue;
    usedTypes.add(play.pattern.type);
    others.push(play);
    if (others.length === 3) break;
  }
  if (others.length < 3) return null;
  const plays = shuffle(rng, [target, ...others]);
  const note = `口诀只管出哪种牌型；同一种牌型里出哪一手，看你自己的牌。${bombIds.size > 0 ? '几个选项都没拆你手里的炸弹。' : ''}`;
  return {
    ...base,
    mode: 'choice',
    prompt: `${situation(state, scene)}。按口诀，下面哪一手${avoid ? '先别出' : '该先出'}？`,
    groups,
    options: plays.map(optionLabel),
    correctIndex: plays.indexOf(target),
    optionPlays: plays,
    explanation: explain(spec.saying, lead, note),
  };
}

const MAX_ATTEMPTS = 400;

export function generateSayingQuiz(seed: number, tier: QuizTier): SayingQuiz {
  const rng = createRng(Math.imul(seed, 0x2545f491) + 0x3c6ef372 + tier * 0x5bd1e995);
  const branch = pickOne(rng, SAYING_BRANCHES[tier]);
  if (tier === 1) return introQuiz(rng, seed, branch);
  for (let i = 0; i < MAX_ATTEMPTS; i += 1) {
    const quiz = sceneQuiz(rng, seed, tier, branch);
    if (quiz && quiz.correctIndex >= 0 && new Set(quiz.options).size === quiz.options.length) return quiz;
  }
  throw new Error(`出题失败：口诀题 ${branch} 多次尝试仍未得到合格题目`);
}
