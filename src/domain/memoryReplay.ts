import type { Card } from '@/types/guandan';
import type { GameState, PlayerPosition } from '@/types/simulation';
import { POSITION_NAMES } from '@/types/simulation';
import { applyGameAction, createTableGame, TURN_ORDER } from './guandanGame';
import { cardText } from './guandanMatch';
import { isWildCard, patternLabel } from './guandanRules';
import type { HandPattern } from './guandanRules';
import { createRng, pickOne, shuffle } from './random';
import type { Rng } from './random';
import type { QuizTier } from './quizTypes';
import { decideAction, isBombLike } from './tableAI';

/**
 * 记牌题：只看这一副已经出过的牌和你手里的牌就能算出答案。
 * 计数一律按实体牌：红桃级牌当配打出去也还是一张级牌。
 */
export type MemoryQuestionType =
  | 'playedBigJoker' | 'playedSmallJoker' | 'playedLevel' | 'playedWild'
  | 'outsideBigJoker' | 'outsideSmallJoker' | 'outsideLevel' | 'outsideWild'
  | 'bombs' | 'cardsLeft';

export interface MemoryQuestion {
  type: MemoryQuestionType;
  prompt: string;
  options: string[];
  correctIndex: number;
  answer: number;
  explanation: string;
  /** “剩几张牌”问的是谁。 */
  target?: PlayerPosition;
}

/** 回放里的一步：出牌或“不要”。 */
export interface ReplayStep {
  player: PlayerPosition;
  cards?: Card[];
  /** 含逢人配当什么牌，重放时要原样交给状态机。 */
  pattern?: HandPattern;
  label?: string;
}

export interface MemoryReplay {
  seed: number;
  tier: QuizTier;
  /** 实际发牌用的种子：createTableGame(deal) 能重现这一副。 */
  deal: number;
  level: string;
  /** 你开局的 27 张；回放时按你出掉的牌逐步减少。 */
  openingHand: Card[];
  steps: ReplayStep[];
  /** 回放结束时你手里的牌。 */
  hand: Card[];
  question: MemoryQuestion;
}

/** 回放打到第几手出牌（“不要”不算）就停下来提问。 */
export const REPLAY_PLAYS: Record<QuizTier, number> = { 1: 8, 2: 16, 3: 22 };

/** 入门只打 8 手，几乎没人出炸弹，所以炸弹题从进阶开始。 */
const REPLAY_TYPES: Record<QuizTier, MemoryQuestionType[]> = {
  1: ['playedBigJoker', 'playedSmallJoker', 'playedLevel', 'playedWild'],
  2: ['outsideBigJoker', 'outsideSmallJoker', 'playedLevel', 'outsideWild', 'bombs', 'cardsLeft'],
  3: ['outsideLevel', 'outsideWild', 'outsideBigJoker', 'outsideSmallJoker', 'bombs', 'cardsLeft'],
};

/** 牌桌上随堂提问用：桌上能看到各家剩几张，所以不问剩牌数。 */
export const TABLE_QUESTION_TYPES: MemoryQuestionType[] = [
  'outsideBigJoker', 'outsideSmallJoker', 'outsideLevel', 'outsideWild', 'playedLevel', 'bombs',
];

/** 两副牌里每种牌的张数：大王、小王、红桃级牌各 2 张，每个点数 8 张。 */
const TOTAL = { JK: 2, jk: 2, level: 8, wild: 2 } as const;

interface Play {
  number: number;
  player: PlayerPosition;
  cards: Card[];
  pattern?: HandPattern;
}

function playsOf(state: GameState): Play[] {
  const plays: Play[] = [];
  for (const entry of state.history) {
    if (entry.action === 'play' && entry.cards) {
      plays.push({ number: plays.length + 1, player: entry.player, cards: entry.cards, pattern: entry.pattern });
    }
  }
  return plays;
}

const handText = (cards: Card[]) => cards.map(cardText).join(' ');

function playText(play: Play): string {
  return `第 ${play.number} 手 ${POSITION_NAMES[play.player]}出${play.pattern ? patternLabel(play.pattern) : ''}（${handText(play.cards)}）`;
}

/** 正确答案加上离它最近的几个数，从小到大排。 */
function numberOptions(answer: number, max: number, unit: string, rng: Rng): { options: string[]; correctIndex: number } {
  const values = shuffle(rng, Array.from({ length: max + 1 }, (_, value) => value).filter((value) => value !== answer))
    .sort((a, b) => Math.abs(a - answer) - Math.abs(b - answer))
    .slice(0, 3);
  const sorted = [answer, ...values].sort((a, b) => a - b);
  return { options: sorted.map((value) => `${value} ${unit}`), correctIndex: sorted.indexOf(answer) };
}

interface CountedCard {
  matches: (card: Card) => boolean;
  name: string;
  total: number;
}

function countedCard(type: MemoryQuestionType, level: string): CountedCard {
  if (type === 'playedBigJoker' || type === 'outsideBigJoker') return { matches: (card) => card.rank === 'JK', name: '大王', total: TOTAL.JK };
  if (type === 'playedSmallJoker' || type === 'outsideSmallJoker') return { matches: (card) => card.rank === 'jk', name: '小王', total: TOTAL.jk };
  if (type === 'playedWild' || type === 'outsideWild') {
    return { matches: (card) => isWildCard(card, level), name: `红桃 ${level}（逢人配）`, total: TOTAL.wild };
  }
  return { matches: (card) => card.rank === level, name: `级牌 ${level}（含红桃 ${level} 配）`, total: TOTAL.level };
}

/** 按这一副的出牌记录和 viewer 手里的牌出一道记牌题。target 只用于“剩几张牌”。 */
export function memoryQuestion(
  state: GameState,
  type: MemoryQuestionType,
  rng: Rng,
  viewer: PlayerPosition = 'self',
  target: PlayerPosition = pickOne(rng, TURN_ORDER.filter((position) => position !== viewer)),
): MemoryQuestion {
  const level = state.table.level;
  const plays = playsOf(state);
  const make = (prompt: string, answer: number, max: number, unit: string, explanation: string): MemoryQuestion => ({
    type, prompt, answer, explanation, ...numberOptions(answer, max, unit, rng),
  });

  if (type === 'bombs') {
    const bombs = plays.filter((play) => play.pattern && isBombLike(play.pattern));
    const list = bombs.length > 0 ? bombs.map(playText).join('；') : '这一段没人出过炸弹';
    return make('到现在为止，这一副一共出过几个炸弹？（四张及以上的炸弹、同花顺、四大天王都算）', bombs.length, Math.max(4, bombs.length + 2), '个',
      `${list}。一共 ${bombs.length} 个。`);
  }

  if (type === 'cardsLeft') {
    const played = plays.filter((play) => play.player === target).reduce((sum, play) => sum + play.cards.length, 0);
    const left = 27 - played;
    const list = plays.filter((play) => play.player === target).map((play) => `${play.cards.length} 张`).join(' + ');
    return {
      ...make(`${POSITION_NAMES[target]}现在手里还剩几张牌？`, left, 27, '张',
        `每家开局 27 张。${POSITION_NAMES[target]}出过：${list || '还没出过牌'}，共 ${played} 张，所以还剩 ${left} 张。`),
      target,
    };
  }

  const counted = countedCard(type, level);
  const seen = plays.filter((play) => play.cards.some(counted.matches));
  const played = seen.reduce((sum, play) => sum + play.cards.filter(counted.matches).length, 0);
  const seenText = seen.length > 0 ? `出过的：${seen.map(playText).join('；')}，共 ${played} 张` : `这一段没出过${counted.name}`;

  if (type.startsWith('played')) {
    return make(`到现在为止，桌上一共出过几张${counted.name}？`, played, counted.total, '张', `${seenText}。`);
  }

  const mine = state.players[viewer].cards.filter(counted.matches).length;
  const outside = counted.total - played - mine;
  return make(`除了你手里的，还有几张${counted.name}没出（在另外三家手里）？`, outside, counted.total, '张',
    `两副牌一共 ${counted.total} 张。${seenText}；你手里 ${mine} 张。所以还剩 ${counted.total} − ${played} − ${mine} = ${outside} 张在别人手里。`);
}

export const playCount = (state: GameState) => state.history.filter((entry) => entry.action === 'play').length;

/** 牌桌随堂提问：距上次提问至少出了这么多手牌，且轮到你时才问。 */
export const TABLE_QUIZ_EVERY = 12;

/** 不超过 plays 的最近一个提问节点（0、12、24…）。 */
export const lastQuizMark = (plays: number) => plays - (plays % TABLE_QUIZ_EVERY);

/** 按一定概率允许答案为 0，避免玩家养成“永远排除 0”的应试套路。 */
const ALLOW_ZERO_RATE = 0.25;

/** 牌桌上问一道记牌题：题型随机，保留约 25% 答案为 0 的题（避免永远不选 0），其余优先非 0。 */
export function tableQuestion(state: GameState, seed: number): MemoryQuestion {
  const rng = createRng(seed);
  const allowZero = rng() < ALLOW_ZERO_RATE;
  const questions = shuffle(rng, TABLE_QUESTION_TYPES).map((type) => memoryQuestion(state, type, createRng(seed + 1)));
  if (allowZero) return questions[0];
  return questions.find((question) => question.answer > 0) ?? questions[0];
}

/** 电脑代四家把一副打到第 plays 手出牌为止；中途打完了返回 null。 */
function playUntil(seed: number, plays: number): { state: GameState; opening: Card[] } | null {
  const game = createTableGame(seed);
  let state = game.state;
  while (playCount(state) < plays) {
    if (state.table.phase !== 'playing') return null;
    const position = state.table.currentPlayer;
    const result = applyGameAction(state, position, decideAction(state, position).action);
    if (!result.valid) throw new Error(`回放第 ${state.history.length + 1} 步非法：${result.reason}`);
    state = result.state;
  }
  if (state.table.phase !== 'playing') return null;
  return { state, opening: game.initialHands.self };
}

const ATTEMPTS = 20;

/** 按种子出一道记牌回放题：四家都由电脑代打，看完回放再答。 */
export function generateReplay(seed: number, tier: QuizTier): MemoryReplay {
  const pickRng = createRng(Math.imul(seed ^ 0x5bd1e995, 31) + tier);
  const allowZero = pickRng() < ALLOW_ZERO_RATE;
  const types = shuffle(pickRng, REPLAY_TYPES[tier]);
  let chosen: { deal: number; state: GameState; opening: Card[]; question: MemoryQuestion } | null = null;
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const deal = (Math.imul(seed, 2654435761) + attempt * 40503 + tier) >>> 0;
    const played = playUntil(deal, REPLAY_PLAYS[tier]);
    if (!played) continue;
    const questions = types.map((type) => memoryQuestion(played.state, type, createRng(deal)));
    if (allowZero) {
      chosen = { deal, ...played, question: questions[0] };
      break;
    }
    // 多数题仍优先非 0，避免整批都是 0 失去记牌意义；但上面保留了约 25% 允许 0，破除“永远排除 0”的套路。
    const question = questions.find((item) => item.answer > 0);
    chosen ??= { deal, ...played, question: questions[0] };
    if (question) {
      chosen = { deal, ...played, question };
      break;
    }
  }
  if (!chosen) throw new Error(`种子 ${seed} 连续 ${ATTEMPTS} 次都在第 ${REPLAY_PLAYS[tier]} 手前打完了`);
  const { deal, state, opening, question } = chosen;
  return {
    seed,
    tier,
    deal,
    level: state.table.level,
    openingHand: opening,
    steps: state.history.map((entry) => ({
      player: entry.player,
      cards: entry.cards,
      pattern: entry.pattern,
      label: entry.pattern ? patternLabel(entry.pattern) : undefined,
    })),
    hand: state.players.self.cards,
    question,
  };
}
