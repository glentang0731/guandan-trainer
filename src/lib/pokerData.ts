import type { ArrangeProblem, DecisionProblem, Card } from '@/types/guandan';
import { classifyHand, getPreferredPattern, patternLabel } from '@/domain/guandanRules';

function c(rank: string, suit: 'h'|'s'|'d'|'c', wild?: boolean): Card {
  const suitMap: Record<string, import('@/types/guandan').Suit> = { h: 'hearts', s: 'spades', d: 'diamonds', c: 'clubs' };
  return { rank, suit: suitMap[suit], isWild: wild };
}
function j(color: 'red'|'black'): Card {
  return { rank: color === 'red' ? 'jk' : 'JK', suit: null };
}

// ==================== ARRANGE PROBLEMS (12 total) ====================

export const arrangeProblems: ArrangeProblem[] = [
  // --- Level 1: 打2-5 基础 ---
  {
    id: 'a1',
    level: '5',
    cards: [
      j('black'), c('5','h',true), c('5','s'), c('5','d'), c('A','h'), c('A','s'), c('A','d'), c('A','c'),
      c('K','h'), c('K','s'), c('Q','h'), c('Q','s'), c('J','h'), c('J','s'), c('10','h'), c('10','s'),
      c('9','h'), c('9','s'), c('8','h'), c('8','s'), c('7','h'), c('7','s'), c('6','h'), c('6','s'),
      c('4','h'), c('4','s'), c('3','h'),
    ],
    optimalHands: [],
    optimalCount: 7,
    explanation: '667788991010JJ六连对(6对=12张)，QQ对子，KK对子，AAAA天然炸，444+55三带二(红桃5当4用)，3单张，大王单张。共7手。',
  },
  {
    id: 'a2',
    level: '4',
    cards: [
      j('black'), j('red'), c('4','h',true), c('4','s'), c('4','d'), c('K','h'), c('K','s'), c('K','d'), c('K','c'),
      c('Q','h'), c('Q','s'), c('J','h'), c('J','s'), c('10','h'), c('10','s'), c('9','h'), c('9','s'),
      c('8','h'), c('8','s'), c('7','h'), c('7','s'), c('6','h'), c('6','s'), c('5','h'), c('5','s'),
      c('3','h'), c('3','s'),
    ],
    optimalHands: [],
    optimalCount: 5,
    explanation: '334455667788六连对(6对=12张)，991010JJQQ四连对(4对=8张)，KKKKK五头炸(红桃4当K用)，双王各单张。共5手。',
  },
  {
    id: 'a3',
    level: '3',
    cards: [
      c('3','h',true), c('3','s'), c('3','d'), c('3','c'), c('A','h'), c('A','s'), c('K','h'), c('K','s'),
      c('Q','h'), c('Q','s'), c('Q','d'), c('J','h'), c('J','s'), c('J','d'), c('10','h'), c('10','s'),
      c('9','h'), c('9','s'), c('8','h'), c('8','s'), c('7','h'), c('7','s'), c('6','h'), c('6','s'),
      c('5','h'), c('5','s'), c('4','h'),
    ],
    optimalHands: [],
    optimalCount: 6,
    explanation: '3333天然炸(4张)，QQQ+JJJ钢板(6张)，10109988776655六连对(6对=12张)，AA对子，KK对子，单张4。共6手。',
  },
  // --- Level 2: 打6-8 逢人配 ---
  {
    id: 'a4',
    level: '7',
    cards: [
      j('black'), j('red'), c('7','h',true), c('7','s'), c('7','d'), c('A','h'), c('A','s'), c('K','h'), c('K','s'),
      c('Q','d'), c('Q','c'), c('J','h'), c('J','s'), c('10','h'), c('10','d'), c('9','h'), c('9','s'), c('9','c'),
      c('8','h'), c('8','s'), c('8','d'), c('8','c'), c('6','c'), c('4','h'), c('4','d'), c('3','h'), c('3','s'),
    ],
    optimalHands: [],
    optimalCount: 8,
    explanation: '1010JJQQKKAA五连对(10张)，8888天然炸(4张)，9999炸(红桃7配9)，77对子，44对子，33对子，单6，双王。共8手。',
  },
  {
    id: 'a5',
    level: '8',
    cards: [
      j('black'), j('red'), c('8','h',true), c('8','s'), c('8','d'), c('8','c'), c('A','h'), c('A','s'),
      c('K','d'), c('K','c'), c('Q','h'), c('Q','s'), c('J','d'), c('J','c'), c('10','h'), c('10','d'),
      c('9','h'), c('9','s'), c('9','d'), c('9','c'), c('7','h'), c('7','s'), c('6','d'), c('6','c'),
      c('5','h'), c('4','s'), c('3','d'),
    ],
    optimalHands: [],
    optimalCount: 8,
    explanation: '667788三连对(6张)，9999天然炸(4张)，1010JJQQKKAA五连对(10张)，55对子(红桃8配5)，单8、单4、单3，双王。共8手。',
  },
  {
    id: 'a6',
    level: '6',
    cards: [
      j('black'), c('6','h',true), c('6','s'), c('6','d'), c('A','h'), c('A','s'), c('A','d'),
      c('K','h'), c('K','s'), c('K','d'), c('Q','h'), c('Q','s'), c('J','h'), c('J','s'),
      c('10','h'), c('10','s'), c('9','h'), c('9','s'), c('8','h'), c('8','s'), c('7','h'),
      c('7','s'), c('5','h'), c('5','s'), c('4','h'), c('4','s'), c('3','h'),
    ],
    optimalHands: [],
    optimalCount: 7,
    explanation: 'JJ101099887766六连对(12张)，QQQKK三带二(红桃6配Q)，AAA55三带二，44对子，单K、单3、单王。共7手。',
  },
  // --- Level 3: 打9-A 复杂 ---
  {
    id: 'a7',
    level: '9',
    cards: [
      j('black'), j('red'), c('9','h',true), c('9','s'), c('9','d'), c('9','c'), c('A','h'), c('A','s'),
      c('K','h'), c('K','s'), c('K','d'), c('Q','h'), c('Q','s'), c('Q','d'), c('J','h'), c('J','s'),
      c('10','h'), c('10','s'), c('8','h'), c('8','s'), c('7','h'), c('7','s'), c('6','h'), c('6','s'),
      c('5','h'), c('5','s'), c('3','h'),
    ],
    optimalHands: [],
    optimalCount: 7,
    explanation: 'QQQQ炸(红桃9配Q)，KKKAA三带二，JJ1010二连对，88776655四连对，999三头，单3，双王。共7手。',
  },
  {
    id: 'a8',
    level: '10',
    cards: [
      c('10','h',true), c('10','s'), c('10','d'), c('10','c'), c('A','h'), c('A','s'), c('A','d'), c('A','c'),
      c('K','h'), c('K','s'), c('K','d'), c('Q','h'), c('Q','s'), c('Q','d'), c('J','h'), c('J','s'),
      c('9','h'), c('9','s'), c('8','h'), c('8','s'), c('7','h'), c('7','s'), c('6','h'), c('6','s'),
      c('5','h'), c('5','s'), c('4','h'),
    ],
    optimalHands: [],
    optimalCount: 6,
    explanation: '10101010天然炸，AAAA天然炸，KKKQQQ钢板，9988776655五连对，JJ对子，单4。共6手。',
  },
  {
    id: 'a9',
    level: 'J',
    cards: [
      j('black'), c('J','h',true), c('J','s'), c('J','d'), c('A','h'), c('A','s'), c('A','d'), c('K','h'),
      c('K','s'), c('K','d'), c('K','c'), c('Q','h'), c('Q','s'), c('Q','d'), c('Q','c'), c('10','h'),
      c('10','s'), c('10','d'), c('9','h'), c('9','s'), c('8','h'), c('8','s'), c('7','h'), c('7','s'),
      c('6','h'), c('6','s'), c('5','h'),
    ],
    optimalHands: [],
    optimalCount: 7,
    explanation: '101010JJJ钢板(红桃J当J)，KKKK炸，QQQQ炸，AAA99三带二，887766三连对，单5，单王。共7手。',
  },
  {
    id: 'a10',
    level: 'Q',
    cards: [
      j('black'), j('red'), c('Q','h',true), c('Q','s'), c('Q','d'), c('Q','c'), c('A','h'), c('A','s'),
      c('K','h'), c('K','s'), c('K','d'), c('K','c'), c('J','h'), c('J','s'), c('J','d'), c('10','h'),
      c('10','s'), c('10','d'), c('9','h'), c('9','s'), c('8','h'), c('8','s'), c('7','h'), c('7','s'),
      c('6','h'), c('6','s'), c('5','h'),
    ],
    optimalHands: [],
    optimalCount: 7,
    explanation: '55对子(红桃Q配5)，KKKK炸，QQQJJJ钢板，10101099三带二，887766三连对，AA对子，双王。共7手。',
  },
  {
    id: 'a11',
    level: 'K',
    cards: [
      c('K','h',true), c('K','s'), c('K','d'), c('K','c'), c('A','h'), c('A','s'), c('A','d'), c('A','c'),
      c('Q','h'), c('Q','s'), c('Q','d'), c('Q','c'), c('J','h'), c('J','s'), c('J','d'), c('J','c'),
      c('10','h'), c('10','s'), c('9','h'), c('9','s'), c('8','h'), c('8','s'), c('7','h'), c('7','s'),
      c('6','h'), c('6','s'), c('5','h'),
    ],
    optimalHands: [],
    optimalCount: 6,
    explanation: 'KKKK天然炸，AAAA天然炸，QQQQ天然炸，JJJJ天然炸，101099887766五连对，单5。共6手。',
  },
  {
    id: 'a12',
    level: 'A',
    cards: [
      j('black'), j('red'), c('A','h',true), c('A','s'), c('A','d'), c('A','c'), c('K','h'), c('K','s'),
      c('K','d'), c('K','c'), c('Q','h'), c('Q','s'), c('Q','d'), c('Q','c'), c('J','h'), c('J','s'),
      c('J','d'), c('J','c'), c('10','h'), c('10','s'), c('9','h'), c('9','s'), c('8','h'), c('8','s'),
      c('7','h'), c('7','s'), c('6','h'),
    ],
    optimalHands: [],
    optimalCount: 7,
    explanation: 'AAAA天然炸(含红桃A)，KKKK天然炸，QQQQ天然炸，JJJJ天然炸，1010998877四连对，单6，双王。共7手。',
  },
];

export { memoryProblems } from '@/data/memoryQuestions';

// ==================== DECISION PROBLEMS (8 total) ====================

export const decisionProblems: DecisionProblem[] = [
  {
    id: 'd1',
    scenario: '打7。你是头家，手里牌很整：8888炸、顺子34567、顺子910JQK、AA、KK、单5、大王、小王。敌方情况不明。',
    yourHand: [
      c('8','h'),c('8','s'),c('8','d'),c('8','c'),c('3','h'),c('4','h'),c('5','h'),c('6','h'),c('7','h'),
      c('9','h'),c('10','h'),c('J','h'),c('Q','h'),c('K','h'),c('A','h'),c('A','s'),c('K','s'),c('K','d'),
      j('black'), j('red'),
    ],
    teammateCards: 10,
    enemyCards: [12, 13],
    options: ['先出34567', '先出910JQK', '先出AA', '先出8888炸弹'],
    correctIndex: 1,
    explanation: '910JQK是大顺子，外面能接住的概率极低。而且AA、KK、8888都是大牌，被压了有反制手段。先出小顺子容易被敌方中等顺子压掉，失去出牌权。',
    difficulty: 'easy',
  },
  {
    id: 'd2',
    scenario: '打6。队友剩1张牌，敌方A剩2张，敌方B剩5张。轮到你领出，你有单3、单9、对8、小王。',
    yourHand: [c('3','h'), c('9','s'), c('8','h'), c('8','d'), j('red')],
    teammateCards: 1,
    enemyCards: [2, 5],
    options: ['出单3喂队友', '出单9', '出对8', '出小王夺权'],
    correctIndex: 0,
    explanation: '队友剩1张=憋的是单张。出单3门槛最低，队友只要不是2或级牌都能接住直接跑掉。敌方A剩2张可能是一对，但他得轮到他出牌才能出，你先喂队友是正确节奏。',
    difficulty: 'easy',
  },
  {
    id: 'd3',
    scenario: '打A。敌方A只剩1张牌，轮到他领出。你手里有9999炸、对K、单5。队友剩3张，敌方B剩6张。',
    yourHand: [c('9','h'),c('9','s'),c('9','d'),c('9','c'), c('K','h'),c('K','s'), c('5','h')],
    teammateCards: 3,
    enemyCards: [1, 6],
    options: ['等敌方出牌，如果他出单张就用9999炸', '直接9999炸抢权', '出对K', '出单5'],
    correctIndex: 0,
    explanation: '敌方A剩1张，他领出大概率是单张。你等他用掉那张单张，看他队友是否接得住。如果没人接，你队友可能能压住；如果被敌方B接走，你再炸敌方B。直接炸浪费，因为敌方A的单张可能很小，不需要炸。',
    difficulty: 'medium',
  },
  {
    id: 'd4',
    scenario: '打5。你是头家，手里有5555炸、顺子34567、对A、对K、单9、大王。敌方情况不明。',
    yourHand: [
      c('5','h'),c('5','s'),c('5','d'),c('5','c'),c('3','h'),c('4','h'),c('6','h'),c('7','h'),c('8','h'),
      c('A','h'),c('A','s'),c('K','h'),c('K','s'),c('9','h'),j('black'),
    ],
    teammateCards: 12,
    enemyCards: [11, 12],
    options: ['先出34567', '先出对A', '先出5555炸', '先出单9'],
    correctIndex: 0,
    explanation: '34567是封闭牌型先走。而且你有5555炸保底，被压了可以反炸。先出单9是送牌权，先出对A浪费大牌。',
    difficulty: 'easy',
  },
  {
    id: 'd5',
    scenario: '打8。残局。队友剩2张，敌方A剩1张，敌方B剩4张。轮到你领出，你有单3、单6、对7、对J、小王。',
    yourHand: [c('3','h'), c('6','s'), c('7','h'), c('7','d'), c('J','h'), c('J','s'), j('red')],
    teammateCards: 2,
    enemyCards: [1, 4],
    options: ['出单3', '出单6', '出对7', '出对J'],
    correctIndex: 2,
    explanation: '队友剩2张大概率是一对。出对7喂队友。单3单6虽然小，但队友接不住单张。对J太大，可以留着压敌人。',
    difficulty: 'medium',
  },
  {
    id: 'd6',
    scenario: '打9。敌方A出三带二（333+44），队友pass，敌方B也pass。你手里有4444炸、对A、单K。你该？',
    yourHand: [c('4','h'),c('4','s'),c('4','d'),c('4','c'), c('A','h'),c('A','s'), c('K','h')],
    teammateCards: 8,
    enemyCards: [7, 9],
    options: ['4444炸掉', '对A压', 'pass', '单K'],
    correctIndex: 0,
    explanation: '敌方出三带二，只有炸弹能压。4444炸掉夺回出牌权，然后你可以出对A+单K走掉。对A不能压三带二。',
    difficulty: 'medium',
  },
  {
    id: 'd7',
    scenario: '打6。你手里剩单3、单5、小王。队友剩1张，敌方A剩1张，敌方B剩3张。轮到你领出。',
    yourHand: [c('3','h'), c('5','s'), j('red')],
    teammateCards: 1,
    enemyCards: [1, 3],
    options: ['出单3', '出单5', '出小王', 'pass'],
    correctIndex: 0,
    explanation: '队友剩1张=憋单张。出单3喂队友。如果敌方A接走（他剩1张），说明他那张比3大，但你有小王可以压回来继续喂。',
    difficulty: 'easy',
  },
  {
    id: 'd8',
    scenario: '打7。你是头家，手里有7777炸、56789顺子、910JQK顺子、对A、单3、大王。敌方情况不明。',
    yourHand: [
      c('7','h'),c('7','s'),c('7','d'),c('7','c'),c('5','h'),c('6','h'),c('8','h'),c('9','h'),c('10','h'),
      c('9','s'),c('10','s'),c('J','s'),c('Q','s'),c('K','s'),c('A','h'),c('A','s'),c('3','h'),j('black'),
    ],
    teammateCards: 11,
    enemyCards: [10, 12],
    options: ['先出56789', '先出910JQK', '先出对A', '先出7777炸'],
    correctIndex: 1,
    explanation: '910JQK是大顺子，能接住的极少。而且你有7777炸+大王保底。先出小顺子56789容易被压，失去出牌权。',
    difficulty: 'medium',
  },
];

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
  const preferred = getPreferredPattern(result.patterns);
  if (result.valid && preferred) return { valid: true, type: patternLabel(preferred) };
  return { valid: false, type: result.reason ?? '未知牌型' };
}
