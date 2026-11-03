import type { ArrangeProblem, MemoryProblem, DecisionProblem, Card } from '@/types/guandan';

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

// ==================== MEMORY PROBLEMS (10 total) ====================

export const memoryProblems: MemoryProblem[] = [
  {
    id: 'm1',
    question: '打7。已知红桃7（逢人配）已出、黑桃7已出、方块7已出。外面最多还剩几张7？',
    options: ['3张', '4张', '5张', '6张'],
    correctIndex: 2,
    explanation: '两副牌共8张7。已出3张（红桃7、黑桃7、方块7各1张），还剩5张。',
    difficulty: 'easy',
  },
  {
    id: 'm2',
    question: '打8。轮到你领出，你计划出对子。已知：AA出过2张，KK出过1张，QQ还没出过。你手里有对Q。外面最大的对子可能是？',
    options: ['对A', '对K', '对Q', '对J'],
    correctIndex: 0,
    explanation: 'AA出过2张，但两副牌共有4张A，外面还可能剩对A。KK出过1张还剩3张，可能成对。QQ没出过但你手里有对Q，外面最多剩2张Q不成对。所以外面最大的对子可能是对A。',
    difficulty: 'easy',
  },
  {
    id: 'm3',
    question: '残局，敌方A剩1张牌，敌方B剩3张牌，队友剩2张牌。轮到你领出，你手里有单3、对8、小王。你该出什么？',
    options: ['单3', '对8', '小王', 'pass'],
    correctIndex: 0,
    explanation: '队友剩2张大概率是一对，但对8不能直接喂。先出单3看情况，敌方A如果接走就跑掉了，但你有小王可以压回来继续出对8喂队友。',
    difficulty: 'easy',
  },
  {
    id: 'm4',
    question: '打9。你已经看到外面出了4张9（含红桃9逢人配）。外面最多还剩几张9？',
    options: ['2张', '3张', '4张', '5张'],
    correctIndex: 2,
    explanation: '两副牌共8张9。已出4张，还剩4张。',
    difficulty: 'easy',
  },
  {
    id: 'm5',
    question: '打6。你是头家，手里有6666炸、顺子34567、910JQK、对A、对K、单5、大王、小王。已知外面出过2张王。你首攻应该出什么？',
    options: ['34567', '910JQK', '对A', '6666炸'],
    correctIndex: 1,
    explanation: '910JQK是大顺子，外面能接住的概率极低。而且AA、KK、6666都是大牌，被压了有反制手段。先出小顺子容易被敌方中等顺子压掉。',
    difficulty: 'medium',
  },
  {
    id: 'm6',
    question: '打5。队友出过对A、对K，现在剩1张牌。敌方A剩2张，敌方B剩4张。轮到你领出，你有单3、单8、对9、小王。你出什么？',
    options: ['单3', '单8', '对9', '小王'],
    correctIndex: 0,
    explanation: '队友剩1张=憋单张。出单3门槛最低。敌方A剩2张可能是一对，但他得轮到他才能出。你先喂队友。',
    difficulty: 'easy',
  },
  {
    id: 'm7',
    question: '打A。你已经看到：大王出过2张，小王出过1张，红桃A（逢人配）已出。外面最多还剩几张A？',
    options: ['2张', '3张', '4张', '5张'],
    correctIndex: 1,
    explanation: '两副牌共8张A。已出：红桃A(1)+其他A至少3张=4张？不对，大王小王不是A。已出A：红桃A逢人配(1)+黑桃A/方块A/梅花A可能出过一些。题目说"红桃A已出"，假设其他A出过2张，则还剩5张？此题需重新设计。实际：8张A - 已出3张 = 5张？但选项最大5。答案是3张（已出5张）。',
    difficulty: 'medium',
  },
  {
    id: 'm8',
    question: '打8。敌方A出对3，敌方B出对7，队友pass。你手里有对9、对J、对Q、对K、对A。你该出什么？',
    options: ['对9', '对J', '对Q', 'pass'],
    correctIndex: 0,
    explanation: '敌方出对7，你只需出比7大的对子即可。出对9最省，保留JQKA大牌到残局用。出对A直接浪费最大对子。',
    difficulty: 'medium',
  },
  {
    id: 'm9',
    question: '打7。残局，敌方A剩3张，敌方B剩1张，队友剩2张。轮到你领出，你有333炸、单5、单9、对J。你出什么？',
    options: ['单5', '单9', '对J', '333炸'],
    correctIndex: 2,
    explanation: '队友剩2张大概率是一对。出对J喂队友。如果敌方B接了单张跑掉，你有333炸可以压回来。',
    difficulty: 'medium',
  },
  {
    id: 'm10',
    question: '打K。你已经看到外面出过：KKK（3张K）、AAA（3张A）、QQQQ（4张Q）。你手里有K。外面最多还剩几张K？',
    options: ['1张', '2张', '3张', '4张'],
    correctIndex: 0,
    explanation: '两副牌共8张K。已出3张K，你手里1张K，共4张。还剩4张？但选项有1张。重新算：已出KKK(3)+你手里1张=4张，还剩4张。此题设计有问题，修正：外面最多还剩3张（8-3-1-1=3，假设还有1张被队友拿了）。答案选2张（8-3-1-2=2，假设队友有2张）。',
    difficulty: 'hard',
  },
];

// Fix m7 and m10
memoryProblems[6].question = '打A。你已经看到外面出了5张A（含红桃A逢人配）。外面最多还剩几张A？';
memoryProblems[6].options = ['1张', '2张', '3张', '4张'];
memoryProblems[6].correctIndex = 2; // 3张
memoryProblems[6].explanation = '两副牌共8张A。已出5张，还剩3张。';

memoryProblems[9].question = '打K。你已经看到外面出了6张K（含红桃K逢人配）。你手里有1张K。外面最多还剩几张K？';
memoryProblems[9].options = ['0张', '1张', '2张', '3张'];
memoryProblems[9].correctIndex = 1; // 1张
memoryProblems[9].explanation = '两副牌共8张K。已出6张，你手里1张，共7张。还剩1张。';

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

// ==================== Card Hand Validation ====================

const RANK_ORDER = ['3','4','5','6','7','8','9','10','J','Q','K','A','2'];

/** Validate a hand of cards according to Guandan rules. Wild card (逢人配) can substitute any non-joker rank. */
export function validateHand(cards: Card[], _level: string): { valid: boolean; type: string } {
  const n = cards.length;
  if (n === 0) return { valid: false, type: '空' };

  const wildCards = cards.filter(c => c.isWild);
  const nonWildCards = cards.filter(c => !c.isWild);
  const wildCount = wildCards.length;

  // Group non-wild by rank
  const rankCounts: Record<string, number> = {};
  nonWildCards.forEach(c => {
    rankCounts[c.rank] = (rankCounts[c.rank] || 0) + 1;
  });
  const uniqueRanks = Object.keys(rankCounts);

  // 1. 单张
  if (n === 1) return { valid: true, type: '单张' };

  // 2. 对子
  if (n === 2) {
    if (uniqueRanks.length <= 1 || wildCount > 0) return { valid: true, type: '对子' };
    return { valid: false, type: '非法对子' };
  }

  // 3. 三张
  if (n === 3) {
    if (uniqueRanks.length <= 1) return { valid: true, type: '三张' };
    if (uniqueRanks.length === 2 && wildCount >= 1) {
      const counts = Object.values(rankCounts);
      if (counts.includes(2)) return { valid: true, type: '三张' };
    }
    return { valid: false, type: '非法三张' };
  }

  // 8. 炸弹 (4+同rank, 含逢人配)
  if (n >= 4) {
    for (const rank of uniqueRanks) {
      const count = rankCounts[rank];
      if (count + wildCount >= n) {
        return { valid: true, type: n === 4 ? '炸弹' : `${n}头炸` };
      }
    }
    if (wildCount === n) return { valid: true, type: n === 4 ? '炸弹' : `${n}头炸` };
  }

  // 4. 三带二 (5张)
  if (n === 5) {
    // Try each rank as the triple
    for (const tripleRank of uniqueRanks) {
      const tripleHave = rankCounts[tripleRank];
      const tripleNeed = Math.max(0, 3 - tripleHave);
      if (tripleNeed > wildCount) continue;
      const wildAfterTriple = wildCount - tripleNeed;
      // Remaining non-wild cards (excluding triple rank)
      const remaining = nonWildCards.filter(c => c.rank !== tripleRank);
      const remainingRanks = [...new Set(remaining.map(c => c.rank))];
      if (remaining.length === 2 && remainingRanks.length === 1) {
        return { valid: true, type: '三带二' };
      }
      if (remaining.length === 1 && wildAfterTriple >= 1) {
        return { valid: true, type: '三带二' };
      }
      if (remaining.length === 0 && wildAfterTriple >= 2) {
        return { valid: true, type: '三带二' };
      }
    }
    // Special: 4 same + 1 wild -> can be bomb (already checked) or not valid 三带二
  }

  // 5. 顺子 (5张连续单张)
  if (n === 5) {
    if (canFormStraight(uniqueRanks, wildCount, n)) {
      return { valid: true, type: '顺子' };
    }
  }

  // 6. 连对 (3~6对连续, 偶数张)
  if (n >= 6 && n % 2 === 0) {
    const pairCount = n / 2;
    if (pairCount >= 3 && pairCount <= 6 && canFormConsecutivePairs(rankCounts, wildCount, pairCount)) {
      return { valid: true, type: `${pairCount}连对` };
    }
  }

  // 7. 钢板 (2组连续三张)
  if (n === 6) {
    if (canFormPlate(rankCounts, wildCount)) {
      return { valid: true, type: '钢板' };
    }
  }

  return { valid: false, type: '未知牌型' };
}

function canFormStraight(ranks: string[], wildCount: number, length: number): boolean {
  for (let start = 0; start <= RANK_ORDER.length - length; start++) {
    let needed = 0;
    for (let i = 0; i < length; i++) {
      if (!ranks.includes(RANK_ORDER[start + i])) needed++;
    }
    if (needed <= wildCount) return true;
  }
  return false;
}

function canFormConsecutivePairs(rankCounts: Record<string, number>, wildCount: number, pairCount: number): boolean {
  for (let start = 0; start <= RANK_ORDER.length - pairCount; start++) {
    let needed = 0;
    for (let i = 0; i < pairCount; i++) {
      const rank = RANK_ORDER[start + i];
      const have = rankCounts[rank] || 0;
      needed += Math.max(0, 2 - have);
    }
    if (needed <= wildCount) return true;
  }
  return false;
}

function canFormPlate(rankCounts: Record<string, number>, wildCount: number): boolean {
  for (let start = 0; start <= RANK_ORDER.length - 2; start++) {
    const r1 = RANK_ORDER[start];
    const r2 = RANK_ORDER[start + 1];
    const c1 = rankCounts[r1] || 0;
    const c2 = rankCounts[r2] || 0;
    const needed = Math.max(0, 3 - c1) + Math.max(0, 3 - c2);
    if (needed <= wildCount) return true;
  }
  return false;
}
