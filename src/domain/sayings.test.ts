import { describe, expect, it } from 'vitest';
import { classifyHand, createDeck, RULESET_ID } from './guandanRules';
import type { PatternType } from './guandanRules';
import type { Play } from './moveGenerator';
import {
  adviceText,
  differingNote,
  followsSaying,
  getSaying,
  matchSayings,
  PARTNER_TIPS_PER_DAY,
  SAYING_DISPLAY_ORDER,
  SAYING_GROUP_NAMES,
  SAYINGS,
  SAYINGS_INTRO,
  sceneLabel,
  sceneText,
  tableTips,
} from './sayings';
import type { SayingGroup, SayingScene } from './sayings';
import type { Card } from '@/types/guandan';
import type { GameState, PlayerPosition } from '@/types/simulation';

const ALL_IDS = [
  'bomb5not4', 'lead5pair', 'six', 'lead78', 'bomb7not8', 'lead9single10pair',
  'unclearPair', 'jokerSingle', 'smallSingles', 'firstStraight',
  'partner', 'lastOneTwo',
];

const allText = (saying: (typeof SAYINGS)[number]) => [saying.name, ...saying.aliases, saying.meaning, saying.why, saying.except].join('\n');

describe('口诀目录', () => {
  it('12 条齐全、不重复、按设计的顺序和分组', () => {
    expect(SAYINGS.map((saying) => saying.id)).toEqual(ALL_IDS);
    expect(SAYINGS.map((saying) => saying.group)).toEqual(['count', 'count', 'count', 'count', 'count', 'count', 'lead', 'lead', 'lead', 'lead', 'team', 'team']);
    for (const group of Object.keys(SAYING_GROUP_NAMES) as SayingGroup[]) {
      expect(SAYINGS.some((saying) => saying.group === group), group).toBe(true);
    }
  });

  it('每条的名字、意思、为什么、别照搬都写了；名字和别名互不重复', () => {
    const names = SAYINGS.flatMap((saying) => [saying.name, ...saying.aliases]);
    expect(new Set(names).size).toBe(names.length);
    for (const saying of SAYINGS) {
      for (const text of [saying.name, saying.meaning, saying.why, saying.except]) expect(text.trim().length, saying.id).toBeGreaterThan(0);
      expect(getSaying(saying.id)).toBe(saying);
    }
  });

  it('朋友常说的几种叫法都收了', () => {
    const names = SAYINGS.flatMap((saying) => [saying.name, ...saying.aliases]);
    for (const name of ['六必治', '枪不打四', '炸五不炸四', '逢五出二', '逢六出三', '打七不打八', '情况不明，对子先行', '有鬼打一张，没鬼打一夯', '两个小单张，不打不健康', '枪打头一顺，轻易不主顺', '九张打一张，十张打两张', '七张八张正常出夯']) {
      expect(names, name).toContain(name);
    }
  });

  it('不把经验写成规则或保证；“最少手数”只用在“一种最少手数的分法”里', () => {
    const texts = [SAYINGS_INTRO, ...SAYINGS.map(allText)];
    for (const text of texts) {
      for (const banned of ['最优', '保证', '必胜', '正确打法', '木板', '两连对']) expect(text, banned).not.toContain(banned);
      expect(text.replaceAll('一种最少手数的分法', ''), '最少手数').not.toContain('最少手数');
    }
  });

  it('审查找到的说法不再出现：把经验写成禁令、无条件的“走不掉/拦不住/收不回”、错的牌型张数', () => {
    const texts = SAYINGS.map(allText).join('\n');
    for (const banned of ['不能出单张', '不能出对子', '也走不掉', '也拦不住', '收不回来', '能把出牌权收回来', '得拆牌才接得上', '剩 2 张同理', '三张以上', '最小的牌', '没人管时', '只能拆牌或用炸弹', '还能拿另一个炸弹压回来']) {
      expect(texts, banned).not.toContain(banned);
    }
  });
});

const deck = createDeck();

/** 牌面写成“点数:花色”，如 '6:hearts'、'JK:joker'；同一面取不同的实体牌。 */
function cards(...faces: string[]): Card[] {
  const used = new Set<string>();
  return faces.map((face) => {
    const [rank, suit] = face.split(':');
    const card = deck.find((item) => item.rank === rank && (item.suit ?? 'joker') === suit && !used.has(item.id))!;
    used.add(card.id);
    return card;
  });
}

function play(hand: Card[], type: PatternType, level = '2'): Play {
  const pattern = classifyHand(hand, level).patterns.find((item) => item.type === type)!;
  expect(pattern, `${type}`).toBeTruthy();
  return { cards: hand, pattern };
}

function filler(position: string, count: number): Card[] {
  return Array.from({ length: count }, (_, index) => ({ id: `filler-${position}-${index}`, rank: '3', suit: 'clubs' } as Card));
}

interface TableOptions {
  me: Card[];
  counts: Partial<Record<Exclude<PlayerPosition, 'self'>, number>>;
  last?: { player: PlayerPosition; play: Play };
  /** 这一副之前对手出过的牌型（只记牌型，用来认“第一手顺子”）。 */
  earlier?: { player: PlayerPosition; play: Play }[];
  opening?: boolean;
  level?: string;
}

/** 轮到“你”的局面。默认你这一副已经出过牌（不算开局）；张数为 0 的人算已出完。 */
function table(options: TableOptions): GameState {
  const level = options.level ?? '2';
  const count = (position: Exclude<PlayerPosition, 'self'>) => options.counts[position] ?? 15;
  const players = Object.fromEntries((['self', 'enemy1', 'teammate', 'enemy2'] as PlayerPosition[]).map((position) => {
    const hand = position === 'self' ? options.me : filler(position, count(position));
    return [position, { position, name: position, cards: hand, cardCount: hand.length, isOut: hand.length === 0, finishOrder: 0 }];
  })) as GameState['players'];
  const history: GameState['history'] = [];
  if (!options.opening) history.push({ player: 'self', action: 'play', cards: [], pattern: undefined });
  for (const entry of options.earlier ?? []) history.push({ player: entry.player, action: 'play', cards: entry.play.cards, pattern: entry.play.pattern });
  const last = options.last;
  if (last) history.push({ player: last.player, action: 'play', cards: last.play.cards, pattern: last.play.pattern });
  return {
    players,
    table: {
      phase: 'playing',
      rulesetId: RULESET_ID,
      currentPlayer: 'self',
      lastHand: last ? { cards: last.play.cards, player: last.player, type: last.play.pattern.type, pattern: last.play.pattern } : null,
      lastValidPlayer: last?.player ?? null,
      roundStarter: last?.player ?? 'self',
      passCount: 0,
      level,
    },
    history,
    selfIndex: 0,
  };
}

const ids = (scenes: SayingScene[]) => scenes.map((scene) => scene.id);
const find = (scenes: SayingScene[], id: string) => scenes.filter((scene) => scene.id === id);

/** 三张 5、对 8、对 J、对 K：没有小单张，有现成的对子、三张、三带二，没有炸弹。 */
const PLAIN = () => cards('5:clubs', '5:diamonds', '5:spades', '8:clubs', '8:diamonds', 'J:clubs', 'J:diamonds', 'K:spades', 'K:hearts');
/** 三张小单张 3、7、9，加对 K、对 A。 */
const SINGLES = () => cards('3:clubs', '7:diamonds', '9:spades', 'K:clubs', 'K:diamonds', 'A:spades', 'A:hearts');
/** 炸弹 6 加对 K 和两张小单张：只有炸弹压得住对 A。 */
const WITH_BOMB = () => cards('6:clubs', '6:diamonds', '6:spades', '6:hearts', 'K:clubs', 'K:diamonds', '4:clubs', '9:spades');
const pairA = () => play(cards('A:clubs', 'A:diamonds'), 'pair');

describe('场景判定：轮到你领出', () => {
  it('报单不出单、报双不出对：正好剩 1 张、2 张才触发；手里只有单张可出时不提醒', () => {
    expect(find(matchSayings(table({ me: PLAIN(), counts: { enemy1: 1 } }), 'self'), 'lastOneTwo'))
      .toEqual([{ id: 'lastOneTwo', advice: { kind: 'avoid', types: ['single'] }, seats: ['enemy1'], count: 1 }]);
    expect(find(matchSayings(table({ me: PLAIN(), counts: { enemy2: 2 } }), 'self'), 'lastOneTwo'))
      .toEqual([{ id: 'lastOneTwo', advice: { kind: 'avoid', types: ['pair'] }, seats: ['enemy2'], count: 2 }]);
    expect(ids(matchSayings(table({ me: PLAIN(), counts: { enemy1: 3 } }), 'self'))).not.toContain('lastOneTwo');
    expect(ids(matchSayings(table({ me: cards('3:clubs', '9:diamonds'), counts: { enemy1: 1 } }), 'self'))).not.toContain('lastOneTwo');
  });

  it('逢五出二：正好剩 5 张、有现成的对子才触发；对子要拆炸弹才有不算', () => {
    expect(find(matchSayings(table({ me: PLAIN(), counts: { enemy1: 5 } }), 'self'), 'lead5pair'))
      .toEqual([{ id: 'lead5pair', advice: { kind: 'lead', types: ['pair'] }, seats: ['enemy1'], count: 5 }]);
    for (const count of [4, 6]) expect(ids(matchSayings(table({ me: PLAIN(), counts: { enemy1: count } }), 'self'))).not.toContain('lead5pair');
    const bombOnly = cards('Q:clubs', 'Q:diamonds', 'Q:spades', 'Q:hearts', '4:clubs', '7:diamonds', '9:spades');
    expect(ids(matchSayings(table({ me: bombOnly, counts: { enemy1: 5 } }), 'self'))).not.toContain('lead5pair');
  });

  it('逢六出三：正好剩 6 张、有现成的三张或三带二才触发；三张要拆炸弹才有不算', () => {
    expect(find(matchSayings(table({ me: PLAIN(), counts: { enemy2: 6 } }), 'self'), 'six'))
      .toEqual([{ id: 'six', advice: { kind: 'lead', types: ['triple', 'tripleWithPair'] }, seats: ['enemy2'], count: 6 }]);
    expect(ids(matchSayings(table({ me: PLAIN(), counts: { enemy2: 7 } }), 'self'))).not.toContain('six');
    expect(ids(matchSayings(table({ me: SINGLES(), counts: { enemy2: 6 } }), 'self'))).not.toContain('six');
    const bombAndPair = cards('Q:clubs', 'Q:diamonds', 'Q:spades', 'Q:hearts', '5:clubs', '5:diamonds');
    expect(ids(matchSayings(table({ me: bombAndPair, counts: { enemy2: 6 } }), 'self'))).not.toContain('six');
  });

  it('七张八张正常出夯只提醒不对照；九张打一张、十张打两张（十张要有现成的对子）', () => {
    for (const count of [7, 8]) {
      expect(find(matchSayings(table({ me: PLAIN(), counts: { enemy1: count } }), 'self'), 'lead78'))
        .toEqual([{ id: 'lead78', advice: { kind: 'free' }, seats: ['enemy1'], count }]);
    }
    expect(find(matchSayings(table({ me: PLAIN(), counts: { enemy1: 9 } }), 'self'), 'lead9single10pair'))
      .toEqual([{ id: 'lead9single10pair', advice: { kind: 'lead', types: ['single'] }, seats: ['enemy1'], count: 9 }]);
    expect(find(matchSayings(table({ me: PLAIN(), counts: { enemy1: 10 } }), 'self'), 'lead9single10pair'))
      .toEqual([{ id: 'lead9single10pair', advice: { kind: 'lead', types: ['pair'] }, seats: ['enemy1'], count: 10 }]);
    expect(ids(matchSayings(table({ me: PLAIN(), counts: { enemy1: 9 } }), 'self'))).not.toContain('lead78');
    expect(ids(matchSayings(table({ me: PLAIN(), counts: { enemy1: 11 } }), 'self'))).not.toContain('lead9single10pair');
    const twoBombs = cards('Q:clubs', 'Q:diamonds', 'Q:spades', 'Q:hearts', '7:clubs', '7:diamonds', '7:spades', '7:hearts');
    expect(ids(matchSayings(table({ me: twoBombs, counts: { enemy1: 9 } }), 'self'))).not.toContain('lead9single10pair');
    const bombOnly = cards('Q:clubs', 'Q:diamonds', 'Q:spades', 'Q:hearts', '4:clubs', '7:diamonds', '9:spades');
    expect(ids(matchSayings(table({ me: bombOnly, counts: { enemy1: 10 } }), 'self'))).not.toContain('lead9single10pair');
  });

  it('两个小单张：规划里两张以上 2–10 的单张才触发；级牌不算小单张；有人报单时不提醒', () => {
    expect(find(matchSayings(table({ me: SINGLES(), counts: {} }), 'self'), 'smallSingles'))
      .toEqual([{ id: 'smallSingles', advice: { kind: 'lead', types: ['single'], smallOnly: true }, seats: [] }]);
    expect(ids(matchSayings(table({ me: cards('3:clubs', 'K:clubs', 'K:diamonds'), counts: {} }), 'self'))).not.toContain('smallSingles');
    const levelNine = cards('3:clubs', '9:diamonds', 'K:clubs', 'K:diamonds', 'A:spades', 'A:hearts');
    expect(ids(matchSayings(table({ me: levelNine, counts: {}, level: '9' }), 'self'))).not.toContain('smallSingles');
    expect(ids(matchSayings(table({ me: SINGLES(), counts: { enemy1: 1 } }), 'self'))).not.toContain('smallSingles');
  });

  it('开局：你还没出过牌、两个对手都剩 11 张以上；有王打一张、没王打一夯，和“对子先行”一起列出', () => {
    const opening = matchSayings(table({ me: PLAIN(), counts: { enemy1: 27, enemy2: 27 }, opening: true }), 'self');
    expect(ids(opening)).toEqual(['jokerSingle', 'unclearPair']);
    expect(find(opening, 'jokerSingle')[0].advice).toEqual({ kind: 'lead', types: ['tripleWithPair'] });
    const withJoker = matchSayings(table({ me: [...PLAIN(), ...cards('jk:joker', '4:clubs')], counts: { enemy1: 27, enemy2: 27 }, opening: true }), 'self');
    expect(find(withJoker, 'jokerSingle')[0].advice).toEqual({ kind: 'lead', types: ['single'], smallOnly: true });
    expect(followsSaying(find(withJoker, 'jokerSingle')[0], play(cards('jk:joker'), 'single'), PLAIN().length + 2, '2')).toBe(false);
    expect(followsSaying(find(withJoker, 'jokerSingle')[0], play(cards('4:clubs'), 'single'), PLAIN().length + 2, '2')).toBe(true);
    const jokerNoSmall = matchSayings(table({ me: [...PLAIN(), ...cards('jk:joker')], counts: { enemy1: 27, enemy2: 27 }, opening: true }), 'self');
    expect(ids(jokerNoSmall)).toEqual(['unclearPair']);
    expect(ids(matchSayings(table({ me: PLAIN(), counts: { enemy1: 27, enemy2: 11 }, opening: true }), 'self'))).toContain('unclearPair');
    expect(ids(matchSayings(table({ me: PLAIN(), counts: { enemy1: 27, enemy2: 10 }, opening: true }), 'self'))).not.toContain('unclearPair');
    expect(ids(matchSayings(table({ me: PLAIN(), counts: { enemy1: 27, enemy2: 27 } }), 'self'))).toEqual([]);
  });

  it('两家张数不同且冲突时以更危急（张数少）为准，相同合成一条；一手就能出完不提醒；不是你的回合不提醒', () => {
    const two = matchSayings(table({ me: PLAIN(), counts: { enemy1: 5, enemy2: 6 } }), 'self');
    expect(ids(two)).toEqual(['lead5pair']);
    // 报单不出单与九张打一张不互掐；报双不出对与逢五出二不互掐
    expect(ids(matchSayings(table({ me: PLAIN(), counts: { enemy1: 1, enemy2: 9 } }), 'self'))).toEqual(['lastOneTwo']);
    expect(ids(matchSayings(table({ me: PLAIN(), counts: { enemy1: 2, enemy2: 5 } }), 'self'))).toEqual(['lastOneTwo']);
    // 已有明确牌型口诀时不叠加七张八张正常出夯
    expect(ids(matchSayings(table({ me: PLAIN(), counts: { enemy1: 5, enemy2: 7 } }), 'self'))).toEqual(['lead5pair']);
    // 有两张以上小单张的开局，不再同时弹对子先行互掐
    const openingSingles = matchSayings(table({ me: SINGLES(), counts: { enemy1: 27, enemy2: 27 }, opening: true }), 'self');
    expect(ids(openingSingles)).toEqual(['smallSingles']);
    const same = matchSayings(table({ me: PLAIN(), counts: { enemy1: 6, enemy2: 6 } }), 'self');
    expect(same).toEqual([{ id: 'six', advice: { kind: 'lead', types: ['triple', 'tripleWithPair'] }, seats: ['enemy1', 'enemy2'], count: 6 }]);
    expect(sceneText(table({ me: PLAIN(), counts: { enemy1: 6, enemy2: 6 } }), same[0])).toBe('下家和上家都只剩 6 张，轮到你领出');
    expect(matchSayings(table({ me: cards('8:clubs', '8:diamonds'), counts: { enemy1: 5 } }), 'self')).toEqual([]);
    const notMine = table({ me: PLAIN(), counts: { enemy1: 5 } });
    notMine.table.currentPlayer = 'enemy2';
    expect(matchSayings(notMine, 'self')).toEqual([]);
  });

  it('靠逢人配替代才能硬凑出的对子或三张，不算现成牌型，不触发逢五出二/逢六出三', () => {
    const wildAndSingles = cards('5:hearts', '3:clubs', '7:diamonds', '9:spades', 'J:clubs', 'K:diamonds');
    expect(ids(matchSayings(table({ me: wildAndSingles, counts: { enemy1: 5 }, level: '5' }), 'self'))).not.toContain('lead5pair');
    const wildAndPair = cards('5:hearts', '8:clubs', '8:diamonds', 'J:spades', 'K:clubs');
    expect(ids(matchSayings(table({ me: wildAndPair, counts: { enemy1: 6 }, level: '5' }), 'self'))).not.toContain('six');
    // 对手报单时，不拆炸弹只剩散单张，不触发报单不出单
    const bombAndSingles = cards('8:clubs', '8:diamonds', '8:spades', '8:hearts', '5:clubs', 'K:diamonds');
    expect(ids(matchSayings(table({ me: bombAndSingles, counts: { enemy1: 1 }, level: '2' }), 'self'))).not.toContain('lastOneTwo');

    // 两家同时报单报双且不拆规划炸弹只有单张和对子：与单报兜底一致，不弹 lastOneTwo，避免手动出小单张或小对子被误判“已遵守口诀”
    const jokerFallback = cards('3:clubs', '3:diamonds', '9:spades', '9:hearts', 'JK:joker');
    expect(matchSayings(table({ me: jokerFallback, counts: { enemy1: 1, enemy2: 2, teammate: 10 }, level: '2' }), 'self')).toEqual([]);

    const pairFallback = cards('3:clubs', '3:diamonds', '9:spades', '9:hearts', 'J:clubs');
    expect(matchSayings(table({ me: pairFallback, counts: { enemy1: 1, enemy2: 2, teammate: 10 }, level: '2' }), 'self')).toEqual([]);

    // 优先送队友例外（S1）：队友报单有合格小单张可送时，不弹逢五出二/逢六出三/十张打两张；队友报双有合格小对子可送时，不弹逢六出三/九张打一张/两个小单张；无合格小牌时保留原口诀
    const giftAndPair = cards('4:clubs', '8:spades', '8:hearts', 'K:clubs', 'K:diamonds');
    expect(ids(matchSayings(table({ me: giftAndPair, counts: { enemy1: 5, teammate: 1 }, level: '2' }), 'self'))).not.toContain('lead5pair');
    expect(ids(matchSayings(table({ me: giftAndPair, counts: { enemy1: 10, teammate: 1 }, level: '2' }), 'self'))).not.toContain('lead9single10pair');
    expect(ids(matchSayings(table({ me: giftAndPair, counts: { enemy1: 9, teammate: 2 }, level: '2' }), 'self'))).not.toContain('lead9single10pair');
    const noSmallGift = cards('A:spades', 'A:hearts', '2:clubs', '2:diamonds', 'JK:joker');
    expect(ids(matchSayings(table({ me: noSmallGift, counts: { enemy1: 5, teammate: 1 }, level: '2' }), 'self'))).toContain('lead5pair');
    expect(ids(matchSayings(table({ me: giftAndPair, counts: { enemy1: 5, teammate: 2 }, level: '2' }), 'self'))).toContain('lead5pair');
  });
});

describe('场景判定：跟牌', () => {
  it('炸五不炸四：出完剩 5 张要拦；剩 4 张别炸，但炸完再一手就出完时不提醒', () => {
    const five = matchSayings(table({ me: WITH_BOMB(), counts: { enemy1: 5 }, last: { player: 'enemy1', play: pairA() } }), 'self');
    expect(five).toEqual([{ id: 'bomb5not4', advice: { kind: 'stop' }, seats: ['enemy1'], count: 5, onlyBomb: true }]);
    const four = matchSayings(table({ me: WITH_BOMB(), counts: { enemy1: 4 }, last: { player: 'enemy1', play: pairA() } }), 'self');
    expect(four).toEqual([{ id: 'bomb5not4', advice: { kind: 'holdBomb' }, seats: ['enemy1'], count: 4, onlyBomb: true }]);
    const finishAfter = cards('6:clubs', '6:diamonds', '6:spades', '6:hearts', 'K:clubs', 'K:diamonds');
    expect(matchSayings(table({ me: finishAfter, counts: { enemy1: 4 }, last: { player: 'enemy1', play: pairA() } }), 'self')).toEqual([]);
    for (const count of [3, 9]) {
      expect(matchSayings(table({ me: WITH_BOMB(), counts: { enemy1: count }, last: { player: 'enemy1', play: pairA() } }), 'self')).toEqual([]);
    }
  });

  it('“炸完再一手出完”要试每一种实体炸法：红桃 Q 补梅花 4 成同花顺，剩下黑桃 4–7 加方块 3 正好是顺子', () => {
    const me = cards('4:spades', '5:spades', '6:spades', '7:spades', '3:clubs', '5:clubs', '6:clubs', '7:clubs', '3:diamonds', 'Q:hearts');
    const pair = play(cards('A:clubs', 'A:diamonds'), 'pair', 'Q');
    expect(matchSayings(table({ me, counts: { enemy1: 4 }, last: { player: 'enemy1', play: pair }, level: 'Q' }), 'self')).toEqual([]);
    const noFinish = cards('4:spades', '5:spades', '6:spades', '7:spades', '3:clubs', '5:clubs', '6:clubs', '9:clubs', '3:diamonds', 'Q:hearts');
    expect(ids(matchSayings(table({ me: noFinish, counts: { enemy1: 4 }, last: { player: 'enemy1', play: pair }, level: 'Q' }), 'self'))).toEqual(['bomb5not4']);
  });

  it('逢六出三的跟牌一半：剩 6 张、压得住就要拦，普通牌能压也算', () => {
    const pairNine = play(cards('9:clubs', '9:diamonds'), 'pair');
    expect(matchSayings(table({ me: WITH_BOMB(), counts: { enemy2: 6 }, last: { player: 'enemy2', play: pairNine } }), 'self'))
      .toEqual([{ id: 'six', advice: { kind: 'stop' }, seats: ['enemy2'], count: 6, onlyBomb: false }]);
    expect(matchSayings(table({ me: cards('4:clubs', '5:diamonds', '7:spades'), counts: { enemy2: 6 }, last: { player: 'enemy2', play: pairNine } }), 'self')).toEqual([]);
  });

  it('打七不打八：要有炸弹才提醒；剩 8 张的“炸完再一手出完”排除', () => {
    const seven = matchSayings(table({ me: WITH_BOMB(), counts: { enemy1: 7 }, last: { player: 'enemy1', play: pairA() } }), 'self');
    expect(seven).toEqual([{ id: 'bomb7not8', advice: { kind: 'stop' }, seats: ['enemy1'], count: 7, onlyBomb: true }]);
    const eight = matchSayings(table({ me: WITH_BOMB(), counts: { enemy1: 8 }, last: { player: 'enemy1', play: pairA() } }), 'self');
    expect(eight).toEqual([{ id: 'bomb7not8', advice: { kind: 'holdBomb' }, seats: ['enemy1'], count: 8, onlyBomb: true }]);
    const noBomb = cards('K:clubs', 'K:diamonds', '4:clubs', '9:spades');
    const pairNine = play(cards('9:clubs', '9:diamonds'), 'pair');
    expect(matchSayings(table({ me: noBomb, counts: { enemy1: 7 }, last: { player: 'enemy1', play: pairNine } }), 'self')).toEqual([]);
    const finishAfter = cards('6:clubs', '6:diamonds', '6:spades', '6:hearts', 'K:clubs', 'K:diamonds');
    expect(matchSayings(table({ me: finishAfter, counts: { enemy1: 8 }, last: { player: 'enemy1', play: pairA() } }), 'self')).toEqual([]);
    const threeHands = cards('6:clubs', '6:diamonds', '6:spades', '6:hearts', 'K:clubs', 'K:diamonds', '4:clubs');
    expect(matchSayings(table({ me: threeHands, counts: { enemy1: 8 }, last: { player: 'enemy1', play: pairA() } }), 'self')).toEqual([]);
  });

  it('枪打头一顺：对手这一副第一手顺子、只有炸弹压得住才提醒', () => {
    const straight = () => play(cards('3:clubs', '4:diamonds', '5:spades', '6:clubs', '7:diamonds'), 'straight');
    const first = matchSayings(table({ me: WITH_BOMB(), counts: { enemy2: 12 }, last: { player: 'enemy2', play: straight() } }), 'self');
    expect(first).toEqual([{ id: 'firstStraight', advice: { kind: 'stop' }, seats: ['enemy2'], count: 12, onlyBomb: true }]);
    const second = table({ me: WITH_BOMB(), counts: { enemy2: 12 }, last: { player: 'enemy2', play: straight() }, earlier: [{ player: 'enemy1', play: straight() }] });
    expect(matchSayings(second, 'self')).toEqual([]);
    const partnerEarlier = table({ me: WITH_BOMB(), counts: { enemy2: 12 }, last: { player: 'enemy2', play: straight() }, earlier: [{ player: 'teammate', play: straight() }] });
    expect(ids(matchSayings(partnerEarlier, 'self'))).toEqual(['firstStraight']);
    expect(ids(matchSayings(table({ me: WITH_BOMB(), counts: { enemy2: 4 }, last: { player: 'enemy2', play: straight() } }), 'self'))).toEqual(['bomb5not4']);
    expect(matchSayings(table({ me: WITH_BOMB(), counts: { enemy2: 3 }, last: { player: 'enemy2', play: straight() } }), 'self')).toEqual([]);
    expect(ids(matchSayings(table({ me: WITH_BOMB(), counts: { enemy2: 0, enemy1: 12 }, last: { player: 'enemy2', play: straight() } }), 'self'))).not.toContain('firstStraight');
    const bigger = [...WITH_BOMB(), ...cards('8:clubs', '10:diamonds', 'J:spades', 'Q:clubs')];
    expect(matchSayings(table({ me: bigger, counts: { enemy2: 12 }, last: { player: 'enemy2', play: straight() } }), 'self')).toEqual([]);
  });

  it('出牌的对手已出完时看接风的搭档；压上去正好出完不提醒', () => {
    const state = table({ me: WITH_BOMB(), counts: { enemy1: 0, enemy2: 5 }, last: { player: 'enemy1', play: pairA() } });
    const scenes = matchSayings(state, 'self');
    expect(scenes).toEqual([{ id: 'bomb5not4', advice: { kind: 'stop' }, seats: ['enemy1'], count: 5, onlyBomb: true }]);
    expect(sceneText(state, scenes[0])).toBe('下家出了 对子 A 后已出完，没人压就由上家接风，他只剩 5 张，你只有炸弹压得住');
    const fullHouse = play(cards('A:clubs', 'A:diamonds', 'A:spades', '3:clubs', '3:diamonds'), 'tripleWithPair');
    const outFull = table({ me: WITH_BOMB(), counts: { enemy1: 0, enemy2: 5 }, last: { player: 'enemy1', play: fullHouse } });
    expect(sceneText(outFull, matchSayings(outFull, 'self')[0])).toBe('下家出了 三带二（三张 A）后已出完，没人压就由上家接风，他只剩 5 张，你只有炸弹压得住');
    const bombOnly = cards('6:clubs', '6:diamonds', '6:spades', '6:hearts');
    expect(matchSayings(table({ me: bombOnly, counts: { enemy1: 5 }, last: { player: 'enemy1', play: pairA() } }), 'self')).toEqual([]);
  });

  it('对家的牌不压：压得住才提醒；下家快出完、队友已出完、压上去正好出完都不提醒', () => {
    const pairNine = () => play(cards('9:clubs', '9:diamonds'), 'pair');
    const me = cards('K:clubs', 'K:diamonds', '4:clubs');
    expect(matchSayings(table({ me, counts: {}, last: { player: 'teammate', play: pairNine() } }), 'self'))
      .toEqual([{ id: 'partner', advice: { kind: 'pass' }, seats: ['teammate'], onlyBomb: false }]);
    expect(matchSayings(table({ me, counts: { enemy1: 6 }, last: { player: 'teammate', play: pairNine() } }), 'self')).toEqual([]);
    expect(ids(matchSayings(table({ me, counts: { enemy1: 7 }, last: { player: 'teammate', play: pairNine() } }), 'self'))).toEqual(['partner']);
    expect(ids(matchSayings(table({ me, counts: { enemy1: 0, enemy2: 3 }, last: { player: 'teammate', play: pairNine() } }), 'self'))).toEqual(['partner']);
    expect(matchSayings(table({ me, counts: { teammate: 0 }, last: { player: 'teammate', play: pairNine() } }), 'self')).toEqual([]);
    expect(matchSayings(table({ me: cards('K:clubs', 'K:diamonds'), counts: {}, last: { player: 'teammate', play: pairNine() } }), 'self')).toEqual([]);
    expect(matchSayings(table({ me: cards('4:clubs', '5:clubs', '7:clubs'), counts: {}, last: { player: 'teammate', play: pairNine() } }), 'self')).toEqual([]);
  });

  it('牌桌提醒：“对家的牌不压”只在能用炸弹压队友、今天次数没用完时留；其他口诀照常', () => {
    const pairNine = () => play(cards('9:clubs', '9:diamonds'), 'pair');
    const tips = (state: GameState, partnerAllowed: boolean) => ids(tableTips(state, matchSayings(state, 'self'), partnerAllowed));
    const plainBeat = table({ me: cards('K:clubs', 'K:diamonds', '4:clubs'), counts: {}, last: { player: 'teammate', play: pairNine() } });
    expect(ids(matchSayings(plainBeat, 'self'))).toEqual(['partner']);
    expect(tips(plainBeat, true)).toEqual([]);
    const bombBeat = table({ me: WITH_BOMB(), counts: {}, last: { player: 'teammate', play: pairNine() } });
    expect(tips(bombBeat, true)).toEqual(['partner']);
    expect(tips(bombBeat, false)).toEqual([]);
    const onlyBomb = table({ me: WITH_BOMB(), counts: {}, last: { player: 'teammate', play: pairA() } });
    expect(matchSayings(onlyBomb, 'self')[0]).toMatchObject({ id: 'partner', onlyBomb: true });
    expect(tips(onlyBomb, true)).toEqual(['partner']);
    const wildBomb = table({ me: cards('7:clubs', '7:diamonds', '7:spades', '2:hearts', '4:clubs', '9:spades'), counts: {}, last: { player: 'teammate', play: pairNine() } });
    expect(tips(wildBomb, true)).toEqual(['partner']);
    const flush = table({ me: cards('3:spades', '4:spades', '5:spades', '6:spades', '7:spades', '4:clubs'), counts: {}, last: { player: 'teammate', play: pairNine() } });
    expect(tips(flush, true)).toEqual(['partner']);
    const overBomb = table({ me: WITH_BOMB(), counts: {}, last: { player: 'teammate', play: play(cards('5:clubs', '5:diamonds', '5:spades', '5:hearts'), 'bomb') } });
    expect(tips(overBomb, true)).toEqual(['partner']);
    const six = table({ me: PLAIN(), counts: { enemy1: 6 } });
    expect(tips(six, false)).toEqual(ids(matchSayings(six, 'self')));
    expect(PARTNER_TIPS_PER_DAY).toBe(2);
  });
});

describe('照没照口诀出、文字', () => {
  const scene = (advice: SayingScene['advice']): SayingScene => ({ id: 'six', advice, seats: ['enemy1'], count: 6 });
  const hand = cards('5:clubs', '5:diamonds', '5:spades', '8:clubs', '8:diamonds', 'K:spades', '6:clubs', '6:diamonds', '6:spades', '6:hearts');
  const pair = play(cards('8:clubs', '8:diamonds'), 'pair');
  const triple = play(cards('5:clubs', '5:diamonds', '5:spades'), 'triple');
  const king = play(cards('K:spades'), 'single');
  const small = play(cards('8:clubs'), 'single');
  const bomb = play(cards('6:clubs', '6:diamonds', '6:spades', '6:hearts'), 'bomb');

  it('按建议的种类判定；正好出完和“七张八张”不对照', () => {
    expect(followsSaying(scene({ kind: 'lead', types: ['triple', 'tripleWithPair'] }), triple, hand.length, '2')).toBe(true);
    expect(followsSaying(scene({ kind: 'lead', types: ['triple', 'tripleWithPair'] }), pair, hand.length, '2')).toBe(false);
    expect(followsSaying(scene({ kind: 'lead', types: ['single'], smallOnly: true }), small, hand.length, '2')).toBe(true);
    expect(followsSaying(scene({ kind: 'lead', types: ['single'], smallOnly: true }), king, hand.length, '2')).toBe(false);
    expect(followsSaying(scene({ kind: 'lead', types: ['single'], smallOnly: true }), small, hand.length, '8')).toBe(false);
    expect(followsSaying(scene({ kind: 'avoid', types: ['single'] }), king, hand.length, '2')).toBe(false);
    expect(followsSaying(scene({ kind: 'avoid', types: ['single'] }), pair, hand.length, '2')).toBe(true);
    expect(followsSaying(scene({ kind: 'stop' }), bomb, hand.length, '2')).toBe(true);
    expect(followsSaying(scene({ kind: 'stop' }), undefined, hand.length, '2')).toBe(false);
    expect(followsSaying(scene({ kind: 'holdBomb' }), undefined, hand.length, '2')).toBe(true);
    expect(followsSaying(scene({ kind: 'holdBomb' }), pair, hand.length, '2')).toBe(true);
    expect(followsSaying(scene({ kind: 'holdBomb' }), bomb, hand.length, '2')).toBe(false);
    expect(followsSaying(scene({ kind: 'pass' }), undefined, hand.length, '2')).toBe(true);
    expect(followsSaying(scene({ kind: 'pass' }), pair, hand.length, '2')).toBe(false);
    expect(followsSaying(scene({ kind: 'free' }), pair, hand.length, '2')).toBeNull();
    expect(followsSaying(scene({ kind: 'stop' }), bomb, 4, '2')).toBeNull();
  });

  it('教练建议和口诀说法不同时的那句话：只列说法不同的口诀，同名只列一次；都一致或不对照时没有', () => {
    const six: SayingScene = { id: 'six', advice: { kind: 'lead', types: ['triple', 'tripleWithPair'] }, seats: ['enemy1'], count: 6 };
    const five: SayingScene = { id: 'lead5pair', advice: { kind: 'lead', types: ['pair'] }, seats: ['enemy2'], count: 5 };
    expect(differingNote([six, five], pair, hand.length, '2')).toBe('口诀“逢六出三”说法不同。两边都是建议，自己拿主意。');
    expect(differingNote([six, five], king, hand.length, '2')).toBe('口诀“逢六出三”“逢五出二”说法不同。两边都是建议，自己拿主意。');
    expect(differingNote([six, { ...six, seats: ['enemy2'] }], king, hand.length, '2')).toBe('口诀“逢六出三”说法不同。两边都是建议，自己拿主意。');
    expect(differingNote([six], triple, hand.length, '2')).toBeNull();
    expect(differingNote([{ ...six, advice: { kind: 'free' } }], king, hand.length, '2')).toBeNull();
    expect(differingNote([], king, hand.length, '2')).toBeNull();
  });

  it('局面和建议的文字', () => {
    const lead = table({ me: PLAIN(), counts: { enemy1: 6 } });
    expect(sceneText(lead, matchSayings(lead, 'self')[0])).toBe('下家只剩 6 张，轮到你领出');
    const nine = table({ me: PLAIN(), counts: { enemy2: 9 } });
    expect(sceneText(nine, find(matchSayings(nine, 'self'), 'lead9single10pair')[0])).toBe('上家还剩 9 张，轮到你领出');
    const follow = table({ me: WITH_BOMB(), counts: { enemy1: 4 }, last: { player: 'enemy1', play: pairA() } });
    expect(sceneText(follow, matchSayings(follow, 'self')[0])).toBe('下家出了 对子 A，出完只剩 4 张，你只有炸弹压得住');
    const singles = table({ me: SINGLES(), counts: {} });
    expect(sceneText(singles, matchSayings(singles, 'self')[0])).toBe('你手里有 3 张小单张，轮到你领出');
    expect(adviceText({ kind: 'lead', types: ['triple', 'tripleWithPair'] })).toBe('出三张或三带二');
    expect(adviceText({ kind: 'lead', types: ['single'], smallOnly: true })).toBe('先出小单张');
    expect(adviceText({ kind: 'avoid', types: ['pair'] })).toBe('别出对子');
    expect(adviceText({ kind: 'holdBomb' })).toBe('别用炸弹压');
    const label = (state: GameState) => matchSayings(state, 'self').map((item) => sceneLabel(state, item));
    expect(label(table({ me: PLAIN(), counts: { enemy1: 6, enemy2: 6 } }))).toEqual(['下家和上家都剩 6 张']);
    expect(label(singles)).toEqual(['你有 3 张小单张']);
    expect(label(follow)).toEqual(['下家这手后剩 4 张']);
    expect(label(table({ me: WITH_BOMB(), counts: { enemy2: 12 }, last: { player: 'enemy2', play: play(cards('3:clubs', '4:diamonds', '5:spades', '6:clubs', '7:diamonds'), 'straight') } }))).toEqual(['上家出了第一手顺子']);
    expect(label(table({ me: WITH_BOMB(), counts: { enemy1: 0, enemy2: 5 }, last: { player: 'enemy1', play: pairA() } }))).toEqual(['下家出完了，没人压就由上家接风（剩 5 张）']);
    expect(label(table({ me: cards('K:clubs', 'K:diamonds', '4:clubs'), counts: {}, last: { player: 'teammate', play: play(cards('9:clubs', '9:diamonds'), 'pair') } }))).toEqual(['队友出的牌']);
    expect(label(table({ me: PLAIN(), counts: { enemy1: 27, enemy2: 27 }, opening: true }))).toEqual(['刚开局', '刚开局']);
    expect(SAYING_DISPLAY_ORDER.length).toBe(12);
    expect(new Set(SAYING_DISPLAY_ORDER)).toEqual(new Set(ALL_IDS));
  });
});
