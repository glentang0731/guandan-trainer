import { PATTERN_GUIDE, RULES_OVERVIEW } from '@/domain/guandanRules';
import type { PatternType } from '@/domain/guandanRules';
import { PLAY_FLOW_RULES } from '@/domain/guandanGame';
import type { Card, GameLevel, Suit } from '@/types/guandan';

export type LessonId = 'power' | 'basic' | 'sequence' | 'bombs' | 'follow' | 'wild';

export interface LessonExample {
  caption: string;
  level: GameLevel;
  cards: string[];
  /** 规则引擎应判出的最大牌型；'invalid' 表示不成牌型；null 表示只是展示。由测试逐条核对。 */
  expect: PatternType | 'invalid' | null;
}

export interface LessonPage {
  title: string;
  points: readonly string[];
  examples: LessonExample[];
}

export interface Lesson {
  id: LessonId;
  title: string;
  pages: LessonPage[];
}

const guide = (type: PatternType) => {
  const item = PATTERN_GUIDE.find((entry) => entry.type === type)!;
  return `${item.name}：${item.description}`;
};

export const LESSONS: Lesson[] = [
  {
    id: 'power',
    title: '牌力与级牌',
    pages: [
      {
        title: '谁大谁小',
        points: [
          RULES_OVERVIEW.deck,
          `从大到小：${RULES_OVERVIEW.rankOrder}。`,
          '“级牌”就是这一局打几。打 5 时，四种花色的 5 都比 A 大，牌面上标蓝色“级”。',
          '每局打几会变，所以先看清“本局打几”再判断大小。',
        ],
        examples: [{ caption: '打 5 时从大到小', level: '5', cards: ['JK', 'jk', '5s', 'As', 'Kd', '3c', '2d'], expect: null }],
      },
    ],
  },
  {
    id: 'basic',
    title: '基本牌型',
    pages: [
      {
        title: '单张、对子、三张、三带二',
        points: [guide('single'), guide('pair'), guide('triple'), guide('tripleWithPair'), '三带二带的那一对不能是两张王。'],
        examples: [
          { caption: '对子', level: '2', cards: ['9s', '9d'], expect: 'pair' },
          { caption: '三张', level: '2', cards: ['7s', '7h', '7c'], expect: 'triple' },
          { caption: '三带二', level: '2', cards: ['Qs', 'Qh', 'Qd', '4c', '4s'], expect: 'tripleWithPair' },
          { caption: '带一对王不行', level: '2', cards: ['Qs', 'Qh', 'Qd', 'JK', 'JK'], expect: 'invalid' },
        ],
      },
    ],
  },
  {
    id: 'sequence',
    title: '顺子、连对、钢板',
    pages: [
      {
        title: '连续的牌',
        points: [guide('straight'), guide('consecutivePairs'), guide('plate'), RULES_OVERVIEW.sequenceRule, '在连续牌型里，级牌按本来的点数排，不算大。'],
        examples: [
          { caption: '顺子', level: '9', cards: ['3s', '4d', '5c', '6s', '7h'], expect: 'straight' },
          { caption: 'A 可以当最小', level: '9', cards: ['Ad', '2s', '3c', '4d', '5s'], expect: 'straight' },
          { caption: '不能绕圈', level: '9', cards: ['Qd', 'Ks', 'Ac', '2d', '3s'], expect: 'invalid' },
          { caption: '三连对', level: '9', cards: ['5s', '5d', '6c', '6s', '7d', '7c'], expect: 'consecutivePairs' },
          { caption: '钢板', level: '2', cards: ['8s', '8d', '8c', '9s', '9d', '9c'], expect: 'plate' },
        ],
      },
    ],
  },
  {
    id: 'bombs',
    title: '炸弹',
    pages: [
      {
        title: '炸弹能压任何普通牌型',
        points: [
          guide('bomb'),
          guide('straightFlush'),
          guide('fourJokers'),
          `从小到大：${RULES_OVERVIEW.bombLadder.map((item) => item.label).join(' < ')}。`,
        ],
        examples: [
          { caption: '4 张炸弹', level: '2', cards: ['6s', '6h', '6c', '6d'], expect: 'bomb' },
          { caption: '5 张炸弹', level: '2', cards: ['Js', 'Jh', 'Jc', 'Jd', 'Js'], expect: 'bomb' },
          { caption: '同花顺', level: '2', cards: ['5s', '6s', '7s', '8s', '9s'], expect: 'straightFlush' },
          { caption: '四大天王', level: '2', cards: ['JK', 'JK', 'jk', 'jk'], expect: 'fourJokers' },
        ],
      },
    ],
  },
  {
    id: 'follow',
    title: '出牌和压牌',
    pages: [
      {
        title: '怎么出、怎么压',
        points: PLAY_FLOW_RULES,
        examples: [
          { caption: '上家出对 9，对 10 能压', level: '2', cards: ['10s', '10d'], expect: 'pair' },
          { caption: '一样是对 9，压不住', level: '2', cards: ['9c', '9h'], expect: 'pair' },
        ],
      },
    ],
  },
  {
    id: 'wild',
    title: '逢人配',
    pages: [
      {
        title: '红桃级牌是“配”',
        points: [...RULES_OVERVIEW.wildRules.slice(0, 3), '牌面上带金色“配”的就是逢人配。'],
        examples: [
          { caption: '打 7：配当 9，凑成炸弹', level: '7', cards: ['7h', '9s', '9d', '9c'], expect: 'bomb' },
          { caption: '打 7：配当黑桃 10，凑成同花顺', level: '7', cards: ['7h', '8s', '9s', 'Js', 'Qs'], expect: 'straightFlush' },
          { caption: '配不能当王', level: '7', cards: ['7h', 'JK'], expect: 'invalid' },
        ],
      },
    ],
  },
];

export const LESSON_ORDER: LessonId[] = LESSONS.map((lesson) => lesson.id);

export function getLesson(id: LessonId): Lesson {
  return LESSONS.find((lesson) => lesson.id === id)!;
}

const SUIT_BY_LETTER: Record<string, Suit> = { h: 'hearts', s: 'spades', d: 'diamonds', c: 'clubs' };

/** 'Qs' → 黑桃 Q；'JK'/'jk' → 大王/小王。同一例子里的牌各有独立 ID。 */
export function exampleCards(example: LessonExample, prefix: string): Card[] {
  return example.cards.map((code, index) => {
    if (code === 'JK' || code === 'jk') return { id: `${prefix}-${index}`, rank: code, suit: null };
    return { id: `${prefix}-${index}`, rank: code.slice(0, -1), suit: SUIT_BY_LETTER[code.at(-1)!] };
  });
}
