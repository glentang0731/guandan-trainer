import { PATTERN_GUIDE, RULES_OVERVIEW } from '@/domain/guandanRules';
import type { PatternType } from '@/domain/guandanRules';
import { PLAY_FLOW_RULES } from '@/domain/guandanGame';
import { MATCH_RULES } from '@/domain/guandanMatch';
import { SAYINGS_INTRO } from '@/domain/sayings';
import type { SayingId } from '@/domain/sayings';
import { TEAMPLAY_INTRO, TEAMPLAY_TAKEAWAYS } from '@/domain/teamplay';
import type { Card, GameLevel, Suit } from '@/types/guandan';

export type LessonId = 'power' | 'basic' | 'sequence' | 'bombs' | 'follow' | 'wild' | 'tribute' | 'upgrade' | 'sayCount' | 'sayLead' | 'sayTeam' | 'teamGive' | 'teamBlock';

export interface LessonExample {
  caption: string;
  level: GameLevel;
  cards: string[];
  /** 规则引擎应判出的最大牌型；'invalid' 表示不成牌型；null 表示只是展示。由测试逐条核对。 */
  expect: PatternType | 'invalid' | null;
  /** 整局示例：这几张里该进贡的（give）或能还贡的（returnable），写牌的代码，由测试用整局规则核对。 */
  match?: { give: string[] } | { returnable: string[] };
}

export interface LessonPage {
  title: string;
  /** 页首说明（比如“这是教练思路，不是规则”），和要点分开显示。 */
  note?: string;
  /** 课程第几版加的这一页（没有 = 第 1 版）。已学过旧版的人会自动补上新页。 */
  addedIn?: number;
  points: readonly string[];
  examples: LessonExample[];
  /** 这一页讲的口诀，文字取自 SAYINGS。 */
  sayings?: SayingId[];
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
  {
    id: 'tribute',
    title: '进贡、还贡、抗贡',
    pages: [
      {
        title: '进贡：上一副的末游交出最大的牌',
        points: [
          MATCH_RULES[3],
          MATCH_RULES[4],
          '“最大”按这一副的牌力算：大王 > 小王 > 级牌 > A > K …。红桃级牌是逢人配，不用交。',
          '头游和末游是一队的也照样进贡：末游把贡牌交给自己的搭档。',
        ],
        examples: [
          { caption: '打 7：级牌比 A 大，红桃 7 是配不能交，要交 ♠7', level: '7', cards: ['7h', '7s', 'As', 'Kd', '3c'], expect: null, match: { give: ['7s'] } },
          { caption: '打 9：有小王就交小王', level: '9', cards: ['jk', '9s', 'Ah', '9h'], expect: null, match: { give: ['jk'] } },
        ],
      },
      {
        title: '抗贡、还贡、谁先出',
        points: [MATCH_RULES[5], MATCH_RULES[6], MATCH_RULES[7]],
        examples: [
          { caption: '打 J：要还贡时，8 和 4 都能还，Q、K、A 不行', level: 'J', cards: ['Qs', 'Kd', '8c', '4h', 'As'], expect: null, match: { returnable: ['8c', '4h'] } },
          { caption: '打 5：级牌 5 的牌面是 5，也能还', level: '5', cards: ['5s', 'Ks', 'Ah'], expect: null, match: { returnable: ['5s'] } },
        ],
      },
    ],
  },
  {
    id: 'upgrade',
    title: '升级与过 A',
    pages: [
      {
        title: '谁升级、升几级',
        points: [
          MATCH_RULES[0],
          MATCH_RULES[1],
          '例：你头游、队友三游，你们队升 2 级；对手拿头游，只有对手升级，你们的级不动。',
        ],
        examples: [],
      },
      {
        title: '过 A 才算赢一整局',
        points: [
          MATCH_RULES[2],
          '训练器里的“打整局”从两队都是 2 打起，打到有一队过 A 为止。',
        ],
        examples: [],
      },
    ],
  },
  {
    id: 'sayCount',
    title: '口诀：看对手剩几张',
    pages: [
      {
        title: '对手剩 4、5、6 张',
        points: [SAYINGS_INTRO, '每家剩几张一直显示在座位上。对手剩得少时，先想想这几张能凑成什么牌型。'],
        sayings: ['bomb5not4', 'lead5pair', 'six'],
        examples: [
          { caption: '剩 4 张，可能正好是一个炸弹', level: '2', cards: ['9s', '9h', '9c', '9d'], expect: 'bomb' },
          { caption: '剩 5 张，可能是一手顺子', level: '2', cards: ['3s', '4d', '5c', '6s', '7h'], expect: 'straight' },
          { caption: '剩 5 张，也可能是一手三带二', level: '2', cards: ['Js', 'Jh', 'Jd', '4c', '4s'], expect: 'tripleWithPair' },
          { caption: '剩 6 张，可能是钢板', level: '2', cards: ['8s', '8d', '8c', '9s', '9d', '9c'], expect: 'plate' },
          { caption: '剩 6 张，也可能是连对', level: '2', cards: ['5s', '5d', '6c', '6s', '7d', '7c'], expect: 'consecutivePairs' },
        ],
      },
      {
        title: '对手剩 7 到 10 张',
        points: ['剩得多一些时，口诀管的是“炸不炸”和“领出出什么”。'],
        sayings: ['lead78', 'bomb7not8', 'lead9single10pair'],
        examples: [
          { caption: '剩 7 张：一手顺子加一对，两手出完', level: '2', cards: ['3s', '4d', '5c', '6s', '7h', 'Kd', 'Kc'], expect: null },
          { caption: '剩 9 张：一个炸弹加一手三带二', level: '2', cards: ['6s', '6h', '6c', '6d', 'Qs', 'Qh', 'Qd', '4c', '4s'], expect: null },
        ],
      },
    ],
  },
  {
    id: 'sayLead',
    title: '口诀：轮到你领出',
    pages: [
      {
        title: '开局怎么出',
        points: [SAYINGS_INTRO, '下面两条都讲开局领出，说法不一样，各有道理。'],
        sayings: ['unclearPair', 'jokerSingle'],
        examples: [
          { caption: '小对子', level: '2', cards: ['4s', '4d'], expect: 'pair' },
          { caption: '三带二（夯）', level: '2', cards: ['8s', '8h', '8d', '3c', '3s'], expect: 'tripleWithPair' },
        ],
      },
      {
        title: '单张和顺子',
        points: ['小单张指 2 到 10 的单张（不算级牌）。'],
        sayings: ['smallSingles', 'firstStraight'],
        examples: [
          { caption: '顺子正好五张', level: '2', cards: ['9s', '10d', 'Jc', 'Qs', 'Kh'], expect: 'straight' },
          { caption: '四张连着不成牌型', level: '2', cards: ['9s', '10d', 'Jc', 'Qs'], expect: 'invalid' },
        ],
      },
    ],
  },
  {
    id: 'sayTeam',
    title: '口诀：配合与防守',
    pages: [
      {
        title: '别挡队友，别喂对手',
        points: [SAYINGS_INTRO, '对家就是坐你对面的队友。'],
        sayings: ['partner', 'lastOneTwo'],
        examples: [],
      },
    ],
  },
  {
    id: 'teamGive',
    title: '配合：让牌、送牌、接风',
    pages: [
      {
        title: '队友的牌不压',
        note: TEAMPLAY_INTRO,
        points: [
          TEAMPLAY_TAKEAWAYS.teammateHold,
          '这类题只出下家还剩 7 张以上的局面；下家快出完时要不要顶，是另一回事。',
        ],
        examples: [],
      },
      {
        title: '队友报单，送他走',
        points: [
          TEAMPLAY_TAKEAWAYS.teammateGift,
          '队友只剩 1 张、轮到你领出时，出你最小的单张，他只要比这张大就出完了。',
          'A、级牌、大小王这类大牌，队友那一张多半压不过，送不走。',
        ],
        examples: [{ caption: '打 5：队友报单，送 ♣3；♠5 是级牌，太大', level: '5', cards: ['3c', 'Kd', 'Kh', '5s'], expect: null }],
      },
      {
        title: '队友报双，送小对子',
        addedIn: 3,
        points: [
          TEAMPLAY_TAKEAWAYS.teammateGiftPair,
          '队友只剩 2 张、且对手没人报双时，手里有不拆炸弹的小对子（小于 A）就送最小的对子。',
          'A、级牌、王这类大对子，队友多半压不过；三张、顺子、三带二他只有 2 张绝对接不了。',
        ],
        examples: [{ caption: '打 5：队友报双，送对 4；对 A 太大，三张 9 他接不了', level: '5', cards: ['4c', '4d', '9c', '9d', '9s', 'As', 'Ah'], expect: null }],
      },
      {
        title: '接风后第一手',
        addedIn: 2,
        points: [
          TEAMPLAY_TAKEAWAYS.jiefeng,
          '队友出完那一手没人压，出牌权轮到你，这叫接风。',
          '一手能出完就直接出完。',
          '上家或下家只要有没出完的对手报单就别出单张、报双就别出对子（两家同时报单报双且不拆炸弹只有单张和对子时，出最大对子或大王兜底）；其他时候先出组好的牌里最小的一手普通牌。',
          '手里还有普通牌、组好的牌还有 4 手以上、对手也不急时，别领出炸弹。',
        ],
        examples: [],
      },
    ],
  },
  {
    id: 'teamBlock',
    title: '跟牌：顶牌、拆不拆、还贡',
    pages: [
      {
        title: '组好的牌压不住时',
        note: TEAMPLAY_INTRO,
        points: [
          '要拆牌才能压时，先数一数：连这一手在内，出完要比原来多出几手。',
          '上家出的牌，你过了队友还能管；下家出的牌、队友和上家都过了，你就是最后一个能拦的。',
          '对手还剩 10 张以上：拆了要多出手数就先过，炸弹也先留着。',
          '对手报单、报双（只剩 1、2 张）、你又是最后一个能拦的：能压就压，拆了也要拦。',
          '拆了不多出手数，就放心压。',
        ],
        examples: [],
      },
      {
        title: '下家快出完：顶牌',
        addedIn: 2,
        points: [
          TEAMPLAY_TAKEAWAYS.block,
          '上家或还没出完的队友出了 2–10 的小单张或小对子（不是级牌），下家只剩 5 张以内且张数够接：用同类牌里 A 以上（A、级牌、大小王）的牌顶住，先挑打完后剩下的牌手数少的（尽量别拆组合），一样时挑最小的。',
          '你用小牌跟，下家正好用他的小牌压过去，顺手把牌走掉。下家只剩 1、2 张时更不能过。',
          '能一手压上去出完就直接出完；下家只剩 1 张时对子他接不了，不用顶。',
          '队友只剩 1、2 张时先不顶，可能要让给队友；顶牌不用逢人配、不拆炸弹，拆普通组合最多多出 1 手，拆得更多就照平时的跟法。',
        ],
        examples: [{ caption: '打 5：上家出单张 4、下家剩 3 张，用 ♠A 顶；K、9、6 都太小', level: '5', cards: ['6c', '9d', 'Kh', 'As'], expect: null }],
      },
      {
        title: '还贡：还闲着的小单张',
        points: [
          TEAMPLAY_TAKEAWAYS.return,
          '先找不在任何组合里的 2–10 单张，再挑其中最小的；拆开对子、顺子、炸弹去还，剩下的牌更难出。',
        ],
        examples: [
          { caption: '打 J：♦4 是闲着的单张，还它；两张 8 是一对，别拆', level: 'J', cards: ['4d', '8s', '8h', 'Qs', 'As'], expect: null, match: { returnable: ['4d', '8s', '8h'] } },
        ],
      },
    ],
  },
];

export const LESSON_ORDER: LessonId[] = LESSONS.map((lesson) => lesson.id);

export function getLesson(id: LessonId): Lesson {
  return LESSONS.find((lesson) => lesson.id === id)!;
}

/** 课程现在是第几版（各页 addedIn 的最大值）。 */
export function lessonRevision(id: LessonId): number {
  return Math.max(1, ...getLesson(id).pages.map((page) => page.addedIn ?? 1));
}

/** 学过第 fromRevision 版的人要补的页；不传时是整节课。 */
export function lessonPages(id: LessonId, fromRevision?: number): LessonPage[] {
  const pages = getLesson(id).pages;
  return fromRevision === undefined ? pages : pages.filter((page) => (page.addedIn ?? 1) > fromRevision);
}

const SUIT_BY_LETTER: Record<string, Suit> = { h: 'hearts', s: 'spades', d: 'diamonds', c: 'clubs' };

/** 'Qs' → 黑桃 Q；'JK'/'jk' → 大王/小王。同一例子里的牌各有独立 ID。 */
export function exampleCards(example: LessonExample, prefix: string): Card[] {
  return example.cards.map((code, index) => {
    if (code === 'JK' || code === 'jk') return { id: `${prefix}-${index}`, rank: code, suit: null };
    return { id: `${prefix}-${index}`, rank: code.slice(0, -1), suit: SUIT_BY_LETTER[code.at(-1)!] };
  });
}
