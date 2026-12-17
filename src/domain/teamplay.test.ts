import { describe, expect, it } from 'vitest';
import { classifyHand, createDeck, getPreferredPattern, RULESET_ID } from './guandanRules';
import { playSignature } from './moveGenerator';
import type { Play } from './moveGenerator';
import { blockPlay, decideAction, isFormalLastFallback, isValidBlockPlay } from './tableAI';
import { checkReturn, extraHands, flawDetail, flawsOf, flawText, leastExtraHands, outsideCanBeat, returnFlaws, TEAMPLAY_TAKEAWAYS } from './teamplay';
import type { FlawId } from './teamplay';
import type { Card } from '@/types/guandan';
import type { GameState, PlayerPosition } from '@/types/simulation';

const deck = createDeck();
function hand(...faces: string[]): Card[] {
  const used = new Set<string>();
  return faces.map((face) => {
    const [rank, suit] = face.split(':');
    const card = deck.find((item) => item.rank === rank && (item.suit ?? 'joker') === suit && !used.has(item.id))!;
    used.add(card.id);
    return card;
  });
}

/** 张数够用就行的填充牌，ID 各不相同。 */
const filler = (seat: string, count: number): Card[] => Array.from({ length: count }, (_, index) => ({ ...deck[0], id: `${seat}-${index}` }));

function play(cards: Card[], level: string): Play {
  return { cards, pattern: getPreferredPattern(classifyHand(cards, level).patterns, level)! };
}

function table(options: {
  self: Card[];
  counts?: Partial<Record<Exclude<PlayerPosition, 'self'>, number>>;
  last?: { player: PlayerPosition; cards: Card[] };
  level?: string;
}): GameState {
  const level = options.level ?? '2';
  const players = Object.fromEntries((['self', 'enemy1', 'teammate', 'enemy2'] as PlayerPosition[]).map((seat) => {
    const cards = seat === 'self' ? options.self : filler(seat, options.counts?.[seat] ?? 10);
    return [seat, { position: seat, name: seat, cards, cardCount: cards.length, isOut: cards.length === 0, finishOrder: 0 }];
  })) as GameState['players'];
  const last = options.last;
  return {
    players,
    table: {
      phase: 'playing',
      rulesetId: RULESET_ID,
      currentPlayer: 'self',
      lastHand: last ? { player: last.player, cards: last.cards, type: '', pattern: play(last.cards, level).pattern } : null,
      lastValidPlayer: last?.player ?? 'self',
      roundStarter: last?.player ?? 'self',
      passCount: 0,
      level,
    },
    history: [],
    selfIndex: 0,
  };
}

const pick = (cards: Card[], ...indexes: number[]) => indexes.map((index) => cards[index]);
const flaws = (state: GameState, cards?: Card[]): FlawId[] => flawsOf(state, 'self', cards ? play(cards, state.table.level) : undefined);

describe('拆牌多出几手', () => {
  const triple = hand('8:spades', '8:hearts', '8:diamonds', '3:clubs', 'K:diamonds');

  it('从三张里拆一对出去，剩下的牌多出 1 手；出闲着的单张不多出', () => {
    expect(extraHands(triple, play(pick(triple, 0, 1), '2'), '2')).toBe(1);
    expect(extraHands(triple, play(pick(triple, 3), '2'), '2')).toBe(0);
  });

  it('一手出完算 0 手，不算多出', () => {
    const pair = hand('8:spades', '8:hearts');
    expect(extraHands(pair, play(pair, '2'), '2')).toBe(0);
  });

  it('三带二换一对带就不多出手数时，这手不算“要多出手数”（出牌生成会把带哪一对合并成一种）', () => {
    const own = hand('K:spades', 'K:hearts', 'K:diamonds', '8:spades', '8:hearts', '5:spades', '5:hearts', '5:diamonds', '5:clubs');
    const withFives = play(pick(own, 0, 1, 2, 5, 6), '2');
    expect(extraHands(own, withFives, '2')).toBe(1);
    expect(leastExtraHands(own, withFives, '2')).toBe(0);
    const last = hand('3:clubs', '3:diamonds', '3:hearts', '2:clubs', '2:diamonds');
    const state = table({ self: own, counts: { enemy1: 15 }, last: { player: 'enemy1', cards: last } });
    expect(flaws(state, pick(own, 0, 1, 2, 5, 6))).toEqual([]);
  });

  it('同花顺换一种花色组就不多出手数时，也不算“要多出手数”', () => {
    const own = hand('3:spades', '4:spades', '5:spades', '6:spades', '7:spades', '8:spades', '5:clubs', '6:clubs', '7:clubs', '9:clubs',
      '2:hearts', '8:diamonds', '8:diamonds', '8:hearts');
    const clubs = play(pick(own, 6, 7, 8, 9, 10), '2');
    const spadeCards = pick(own, 2, 3, 4, 5, 10);
    const spades = { cards: spadeCards, pattern: classifyHand(spadeCards, '2').patterns.find((pattern) => playSignature(pattern) === playSignature(clubs.pattern))! };
    expect(clubs.pattern.type).toBe('straightFlush');
    expect(spades.pattern.type).toBe('straightFlush');
    expect(extraHands(own, spades, '2')).toBe(1);
    expect(extraHands(own, clubs, '2')).toBe(0);
    expect(leastExtraHands(own, spades, '2')).toBe(0);
  });

  it('解析里的“多出几手”与 leastExtraHands 口径一致，不因选了次优实体牌多报手数', () => {
    const own = hand('K:spades', 'K:hearts', 'K:diamonds', '8:spades', '8:hearts', '5:spades', '5:hearts', '5:diamonds', '5:clubs');
    const withFives = play(pick(own, 0, 1, 2, 5, 6), '2');
    const last = hand('3:clubs', '3:diamonds', '3:hearts', '2:clubs', '2:diamonds');
    const state = table({ self: own, counts: { enemy1: 15 }, last: { player: 'enemy1', cards: last } });
    expect(flawDetail(state, 'self', withFives, 'extraHands').extra).toBe(leastExtraHands(own, withFives, '2'));
  });
});

describe('跟牌：对手出的牌', () => {
  const self = hand('8:spades', '8:hearts', '8:diamonds', '3:clubs', 'K:diamonds');
  const pair5 = hand('5:clubs', '5:diamonds');
  const at = (count: number) => table({ self, counts: { enemy1: count }, last: { player: 'enemy1', cards: pair5 } });

  it('对手剩 3 张以上：拆牌压要多出手数，算不行；对手剩 2 张：拆了也该拦，不算', () => {
    expect(flaws(at(10), pick(self, 0, 1))).toEqual(['extraHands']);
    expect(flaws(at(3), pick(self, 0, 1))).toEqual(['extraHands']);
    expect(flaws(at(2), pick(self, 0, 1))).toEqual([]);
  });

  it('对手剩 1、2 张还能用普通牌压却过，算放他走；剩 3 张过不算', () => {
    expect(flaws(at(2))).toEqual(['letThrough']);
    expect(flaws(at(1))).toEqual(['letThrough']);
    expect(flaws(at(3))).toEqual([]);
  });

  it('上家出的牌：你过了队友还能管，不算放他走；队友已出完才算', () => {
    const fromUpper = (teammate: number) => table({ self, counts: { enemy2: 1, teammate }, last: { player: 'enemy2', cards: pair5 } });
    expect(flaws(fromUpper(10))).toEqual([]);
    expect(flaws(fromUpper(0))).toEqual(['letThrough']);
  });

  it('接风：出牌的对手已出完，看接风的搭档剩几张（2/3 张、9/10 张的边界）', () => {
    const jiefeng = (count: number, cards = self) => table({ self: cards, counts: { enemy1: 0, enemy2: count }, last: { player: 'enemy1', cards: pair5 } });
    expect(flaws(jiefeng(2))).toEqual(['letThrough']);
    expect(flaws(jiefeng(3))).toEqual([]);
    expect(flaws(jiefeng(2), pick(self, 0, 1))).toEqual([]);
    expect(flaws(jiefeng(3), pick(self, 0, 1))).toEqual(['extraHands']);
    const withBomb = hand('9:spades', '9:hearts', '9:diamonds', '9:clubs', '3:clubs', '5:diamonds', 'K:hearts');
    expect(flaws(jiefeng(10, withBomb), pick(withBomb, 0, 1, 2, 3))).toEqual(['wasteBomb']);
    expect(flaws(jiefeng(9, withBomb), pick(withBomb, 0, 1, 2, 3))).toEqual([]);
  });

  it('只有炸弹能压时，对手报单也不算“能压却过”', () => {
    const bombOnly = hand('9:spades', '9:hearts', '9:diamonds', '9:clubs', '3:clubs');
    const state = table({ self: bombOnly, counts: { enemy1: 1 }, last: { player: 'enemy1', cards: hand('K:clubs') } });
    expect(flaws(state)).toEqual([]);
  });

  it('对手还有 10 张以上、自己还要出 3 手以上时用炸弹，算太早；9 张不算；只剩两手也不算', () => {
    const withBomb = hand('9:spades', '9:hearts', '9:diamonds', '9:clubs', '3:clubs', '5:diamonds', 'K:hearts');
    const bomb = pick(withBomb, 0, 1, 2, 3);
    const queen = hand('Q:clubs', 'Q:diamonds');
    const following = (count: number, cards = withBomb) => table({ self: cards, counts: { enemy1: count }, last: { player: 'enemy1', cards: queen } });
    expect(flaws(following(10), bomb)).toEqual(['wasteBomb']);
    expect(flaws(following(9), bomb)).toEqual([]);
    const short = pick(withBomb, 0, 1, 2, 3, 4);
    expect(flaws(following(10, short), pick(short, 0, 1, 2, 3))).toEqual([]);
  });

  it('枪打头一顺：只有炸弹压得住对手第一手顺子时，正式策略炸牌不判 extraHands / wasteBomb，且保留真实多出手数', () => {
    // 打 J，三张 6 + 红桃 J 凑四张炸弹（原规划 4 手无炸弹，拆红桃 J 会多出手数；桌上 9-K 顺子只有炸弹压得住）
    const selfWithWild = hand('6:clubs', '6:diamonds', '6:spades', 'J:hearts', '7:clubs', '8:diamonds', '9:spades', '10:clubs', 'Q:diamonds', '3:clubs');
    const straight = hand('9:clubs', '10:diamonds', 'J:spades', 'Q:hearts', 'K:diamonds');
    const state = table({ self: selfWithWild, level: 'J', counts: { enemy2: 22 }, last: { player: 'enemy2', cards: straight } });
    state.history.push({ player: 'enemy2', action: 'play', cards: straight, pattern: state.table.lastHand!.pattern });
    const wildBomb = play(pick(selfWithWild, 0, 1, 2, 3), 'J');
    expect(leastExtraHands(selfWithWild, wildBomb, 'J')).toBeGreaterThanOrEqual(1);
    expect(flawsOf(state, 'self', wildBomb)).toEqual([]);
    // 对手剩 8 张且自己 > 3 手时，打七不打八留炸弹，不再豁免头一顺
    const eightState = table({ self: selfWithWild, level: 'J', counts: { enemy2: 8 }, last: { player: 'enemy2', cards: straight } });
    eightState.history.push({ player: 'enemy2', action: 'play', cards: straight, pattern: eightState.table.lastHand!.pattern });
    expect(flawsOf(eightState, 'self', wildBomb)).toContain('extraHands');
  });
});

describe('同时报单报双兜底与顶牌严格资格', () => {
  it('两家同时报单报双且手里只有单张和对子：仅正式兜底豁免，手动出小单张/小对子/拆炸弹出大对子均判错；单报单最大单张兜底豁免', () => {
    // R2-A：有大王时大王兜底不判错；手动出小单张 3 或小对 3 仍判 feedLast
    const jokerHand = hand('3:clubs', '3:diamonds', '9:spades', '9:hearts', 'JK:joker');
    const stateA = table({ self: jokerHand, counts: { enemy1: 1, enemy2: 2, teammate: 10 } });
    expect(flaws(stateA, pick(jokerHand, 4))).toEqual([]);
    expect(flaws(stateA, pick(jokerHand, 0))).toContain('feedLast');
    expect(flaws(stateA, pick(jokerHand, 0, 1))).toContain('feedLast');

    // R2-B：有四张 K 炸弹时，对 9 兜底不判错；手动拆四张 K 炸弹出对 K 仍判错
    const pairBombHand = hand('3:clubs', '3:diamonds', '9:spades', '9:hearts', 'J:clubs', 'K:clubs', 'K:diamonds', 'K:spades', 'K:hearts');
    const stateB = table({ self: pairBombHand, counts: { enemy1: 1, enemy2: 2, teammate: 10 } });
    expect(flaws(stateB, pick(pairBombHand, 2, 3))).toEqual([]);
    expect(flaws(stateB, pick(pairBombHand, 0, 1))).toContain('feedLast');
    expect(flaws(stateB, pick(pairBombHand, 5, 6))).toContain('feedLast');

    // 队友同时报单（teammate=1, enemy1=1, enemy2=2）：防守性出最大对子不能误判 giftUnusable
    const pairHand = hand('3:clubs', '3:diamonds', '9:spades', '9:hearts', 'J:clubs');
    const stateC = table({ self: pairHand, counts: { enemy1: 1, enemy2: 2, teammate: 1 } });
    expect(flaws(stateC, pick(pairHand, 2, 3))).toEqual([]);

    // R4 & S6：单独报单且手里全是散单张时，出最大单张（打 8 时级牌 8）不判 feedLast，出更小单张 4 仍判 feedLast；手里不存在的 ♠8 不得通过 isFormalLastFallback
    const allSingles = hand('4:diamonds', '6:diamonds', '8:clubs', '7:clubs');
    const stateR4 = table({ self: allSingles, level: '8', counts: { enemy1: 1, enemy2: 10, teammate: 10 } });
    expect(flaws(stateR4, pick(allSingles, 2))).toEqual([]);
    expect(flaws(stateR4, pick(allSingles, 0))).toContain('feedLast');
    const fakeEight = { id: 'not-in-hand:8s', rank: '8', suit: 'spades' } as Card;
    expect(isFormalLastFallback(stateR4, 'self', play([fakeEight], '8'))).toBe(false);
  });

  it('顶牌资格校验：拆四张 2 炸弹、红桃 2 逢人配或手里不存在的牌不得豁免，合法 ♠A 顶牌才豁免', () => {
    // 固定反例 B1：四张 2 炸弹 + ♠A + 散牌，拆一张 2 顶牌判 pressPartner
    const bomb2Hand = [
      ...hand('A:spades', '2:clubs', '2:diamonds', '2:spades', '7:clubs', '4:diamonds', '9:diamonds'),
      { id: 'deck-1:clubs:2', rank: '2', suit: 'clubs' } as Card,
    ];
    const stateB1 = table({ self: bomb2Hand, level: '2', counts: { enemy1: 2, teammate: 7, enemy2: 10 }, last: { player: 'teammate', cards: hand('3:hearts') } });
    expect(flaws(stateB1, [bomb2Hand[0]])).toEqual([]);
    expect(flaws(stateB1, [bomb2Hand[1]])).toEqual(['pressPartner']);

    // S2：isValidBlockPlay 必须校验实体牌确实在当前手牌里
    const fakeAce = { id: 'not-in-hand:A', rank: 'A', suit: 'hearts' } as Card;
    expect(isValidBlockPlay(stateB1, 'self', play([fakeAce], '2'))).toBe(false);

    // 固定反例 B2：红桃 2 逢人配顶牌判 pressPartner
    const wild2Hand = hand('A:spades', '2:hearts', '7:clubs', '4:diamonds', '9:diamonds');
    const stateB2 = table({ self: wild2Hand, level: '2', counts: { enemy1: 2, teammate: 7, enemy2: 10 }, last: { player: 'teammate', cards: hand('3:hearts') } });
    expect(flaws(stateB2, [wild2Hand[0]])).toEqual([]);
    expect(flaws(stateB2, [wild2Hand[1]])).toEqual(['pressPartner']);
  });
});

describe('跟牌：队友出的牌', () => {
  const self = hand('7:spades', '9:hearts', 'K:clubs');
  const state = table({ self, last: { player: 'teammate', cards: hand('5:clubs') } });

  it('压队友算不行，过没有问题', () => {
    expect(flaws(state, pick(self, 0))).toEqual(['pressPartner']);
    expect(flaws(state)).toEqual([]);
  });

  it('压了正好出完就没有问题', () => {
    const last = hand('7:spades');
    expect(flaws(table({ self: last, last: { player: 'teammate', cards: hand('5:clubs') } }), last)).toEqual([]);
  });
});

describe('领出', () => {
  const triple = hand('8:spades', '8:hearts', '8:diamonds', '3:clubs', 'K:diamonds');

  it('拆组合领出多出手数算不行；对手报单报双时不算', () => {
    expect(flaws(table({ self: triple }), pick(triple, 0))).toEqual(['extraHands']);
    expect(flaws(table({ self: triple }), pick(triple, 3))).toEqual([]);
    expect(flaws(table({ self: triple, counts: { enemy1: 2 } }), pick(triple, 0))).toEqual([]);
  });

  it('对手报单时出单张、报双时出对子算喂牌；张数对不上不算；对手已出完不算', () => {
    const pairHand = hand('8:spades', '8:hearts', '3:clubs', 'K:diamonds');
    expect(flaws(table({ self: pairHand, counts: { enemy2: 1 } }), pick(pairHand, 2))).toEqual(['feedLast']);
    expect(flaws(table({ self: pairHand, counts: { enemy1: 2 } }), pick(pairHand, 0, 1))).toEqual(['feedLast']);
    expect(flaws(table({ self: pairHand, counts: { enemy1: 2 } }), pick(pairHand, 2))).toEqual([]);
    expect(flaws(table({ self: pairHand, counts: { enemy1: 0 } }), pick(pairHand, 2))).toEqual([]);
  });

  it('同牌型里没有比它大的牌（大王单张、对大王；两张大王都在手里时的对小王）不算喂牌', () => {
    const jokers = hand('JK:joker', 'JK:joker', 'jk:joker', 'jk:joker', '3:clubs', '9:diamonds');
    expect(flaws(table({ self: jokers, counts: { enemy1: 1 } }), pick(jokers, 0))).toEqual([]);
    expect(flaws(table({ self: jokers, counts: { enemy1: 1 } }), pick(jokers, 2))).toEqual([]);
    expect(flaws(table({ self: jokers, counts: { enemy1: 2 } }), pick(jokers, 0, 1))).toEqual([]);
    expect(flaws(table({ self: jokers, counts: { enemy1: 2 } }), pick(jokers, 2, 3))).toEqual([]);
    const oneBig = hand('JK:joker', 'jk:joker', 'jk:joker', '3:clubs', '9:diamonds');
    expect(flaws(table({ self: oneBig, counts: { enemy1: 1 } }), pick(oneBig, 1))).toEqual(['feedLast']);
    expect(flaws(table({ self: oneBig, counts: { enemy1: 2 } }), pick(oneBig, 1, 2))).toEqual([]);
    const noBig = hand('jk:joker', 'jk:joker', '3:clubs', '9:diamonds');
    expect(flaws(table({ self: noBig, counts: { enemy1: 2 } }), pick(noBig, 0, 1))).toEqual(['feedLast']);
  });

  it('“压不压得住”按点数花色数牌，不看牌 ID', () => {
    const renamed = hand('JK:joker', 'JK:joker', 'jk:joker', 'jk:joker', '3:clubs').map((card, index) => ({ ...card, id: `x${index}` }));
    expect(outsideCanBeat(renamed, play(pick(renamed, 2), '2'), '2')).toBe(false);
    expect(outsideCanBeat(renamed, play(pick(renamed, 2, 3), '2'), '2')).toBe(false);
    expect(outsideCanBeat(renamed, play(pick(renamed, 4), '2'), '2')).toBe(true);
    const twos = hand('2:hearts', '2:hearts', '2:spades', '2:spades', '2:clubs', '2:clubs', '2:diamonds', 'A:clubs');
    expect(outsideCanBeat(twos, play(pick(twos, 7), '2'), '2'), '剩下的方块 2 和王都压得住 A').toBe(true);
    expect(outsideCanBeat(twos, play(pick(twos, 0, 1), '2'), '2'), '王对子压得住级牌对子').toBe(true);
  });

  it('队友报单：送小单张没问题（拆对子送也不算多出手数）；送 A、级牌算太大；送对子算他接不了；队友已出完都不算', () => {
    const own = hand('8:spades', '8:hearts', '3:clubs', 'A:diamonds', '2:spades');
    const gift = table({ self: own, counts: { teammate: 1 } });
    expect(flaws(gift, pick(own, 2))).toEqual([]);
    expect(flaws(gift, pick(own, 0))).toEqual([]);
    expect(flaws(gift, pick(own, 3))).toEqual(['giftTooBig']);
    expect(flaws(gift, pick(own, 4))).toEqual(['giftTooBig']);
    expect(flaws(gift, pick(own, 0, 1))).toEqual(['giftUnusable']);
    expect(flaws(table({ self: own, counts: { teammate: 0 } }), pick(own, 0, 1))).toEqual([]);
  });

  it('还有普通牌、要出 4 手以上、对手都不急时领出炸弹算太早；对手报双时不算；只剩 3 手不算', () => {
    const withBomb = hand('9:spades', '9:hearts', '9:diamonds', '9:clubs', '3:clubs', '5:diamonds', 'K:hearts');
    const bomb = pick(withBomb, 0, 1, 2, 3);
    expect(flaws(table({ self: withBomb }), bomb)).toEqual(['wasteBomb']);
    expect(flaws(table({ self: withBomb, counts: { enemy2: 2 } }), bomb)).toEqual([]);
    const three = pick(withBomb, 0, 1, 2, 3, 4, 5);
    expect(flaws(table({ self: three }), pick(three, 0, 1, 2, 3))).toEqual([]);
  });

  it('一手出完永远没有问题', () => {
    const pair = hand('8:spades', '8:hearts');
    expect(flaws(table({ self: pair, counts: { teammate: 1, enemy1: 2 } }), pair)).toEqual([]);
  });
});

describe('跟牌用炸弹：组好的牌还有 4 手以上才算用早了（和教练“自己剩 3 手可以炸”一致）', () => {
  const queens = hand('Q:clubs', 'Q:diamonds');
  it('剩 3 手时教练用炸弹抢出牌权，不算错；4 手时算', () => {
    const three = hand('9:spades', '9:hearts', '9:diamonds', '9:clubs', '3:clubs', '5:diamonds');
    const state3 = table({ self: three, counts: { enemy1: 12 }, last: { player: 'enemy1', cards: queens } });
    const coach = decideAction(state3, 'self');
    expect(coach.play?.pattern.type).toBe('bomb');
    expect(flawsOf(state3, 'self', coach.play)).toEqual([]);
    const four = hand('9:spades', '9:hearts', '9:diamonds', '9:clubs', '3:clubs', '5:diamonds', 'K:hearts');
    const state4 = table({ self: four, counts: { enemy1: 12 }, last: { player: 'enemy1', cards: queens } });
    expect(flaws(state4, pick(four, 0, 1, 2, 3))).toEqual(['wasteBomb']);
    expect(decideAction(state4, 'self').action.type).toBe('pass');
  });
});

describe('顶牌', () => {
  const level = '5';
  const at = (enemy1: number, teammate = 8) => table({
    level,
    self: hand('6:clubs', '9:diamonds', 'K:hearts', 'A:spades'),
    counts: { enemy1, teammate, enemy2: 10 },
    last: { player: 'enemy2', cards: hand('4:clubs') },
  });
  const rankOf = (state: GameState, rank: string) => state.players.self.cards.filter((card) => card.rank === rank);

  it('下家快出完：用 K、9、6 跟是“小牌跟”，用 A 顶没有问题', () => {
    const state = at(3);
    expect(flaws(state, rankOf(state, 'A'))).toEqual([]);
    for (const rank of ['K', '9', '6']) expect(flaws(state, rankOf(state, rank)), rank).toEqual(['tooSmallBlock']);
    expect(flawText('tooSmallBlock', flawDetail(state, 'self', play(rankOf(state, 'K'), level), 'tooSmallBlock')))
      .toBe('下家只剩 3 张，用小牌跟，等于给下家留了走小牌的口子');
  });

  it('下家剩 1、2 张时过是“放他走”；剩 3 张时过不算明显不行', () => {
    expect(flaws(at(2))).toEqual(['letThrough']);
    expect(flawText('letThrough', flawDetail(at(2), 'self', undefined, 'letThrough'))).toBe('下家只剩 2 张，能压却过，等于放他走');
    expect(flaws(at(3))).toEqual([]);
  });

  it('不是顶牌局面（下家 6 张、队友剩 2 张）时，小牌跟不算错', () => {
    expect(flaws(at(6), rankOf(at(6), '6'))).toEqual([]);
    const partnerLast = at(3, 2);
    expect(flaws(partnerLast, rankOf(partnerLast, '6'))).toEqual([]);
  });

  it('顶牌拆对 A 多出 1 手：教练照样顶，也不算“多出手数”', () => {
    const own = hand('A:hearts', 'A:spades', '7:clubs', '7:diamonds', '9:clubs');
    const state = table({ level, self: own, counts: { enemy1: 3, teammate: 8 }, last: { player: 'enemy2', cards: hand('4:diamonds') } });
    const chosen = blockPlay(state, 'self')!;
    expect(chosen.cards.map((card) => card.rank)).toEqual(['A']);
    expect(extraHands(own, chosen, level)).toBe(1);
    expect(flaws(state, chosen.cards)).toEqual([]);
  });
});

describe('还贡', () => {
  it('闲着的单张是“干净”的；拆对子去还算不行', () => {
    const own = hand('4:diamonds', '8:spades', '8:hearts', 'Q:spades', 'A:spades');
    expect(checkReturn(own, 'J', own[0])).toEqual({ handsAfter: 3, bombsLost: 0, clean: true });
    expect(checkReturn(own, 'J', own[1]).clean).toBe(false);
    expect(returnFlaws(own, 'J', own[0])).toEqual([]);
    expect(returnFlaws(own, 'J', own[1])).toEqual(['breakForReturn']);
  });

  it('拆炸弹去还：手数一样也算，记下少了几个炸弹', () => {
    const own = hand('6:spades', '6:hearts', '6:diamonds', '6:clubs', '9:spades', 'K:diamonds');
    expect(checkReturn(own, '2', own[0])).toMatchObject({ bombsLost: 1, clean: false });
    expect(returnFlaws(own, '2', own[0])).toEqual(['breakForReturn']);
    expect(returnFlaws(own, '2', own[4])).toEqual([]);
  });

  it('还逢人配算不行（有别的牌能还时）', () => {
    const own = hand('5:hearts', '3:clubs', 'K:spades', 'K:diamonds');
    expect(returnFlaws(own, '5', own[0])).toContain('giveWild');
    expect(returnFlaws(own, '5', own[1])).toEqual([]);
  });

  it('每张能还的牌都要拆组合时，不算谁“不行”', () => {
    const straight = hand('3:spades', '4:diamonds', '5:clubs', '6:spades', '7:hearts');
    for (const card of straight) expect(returnFlaws(straight, 'A', card)).toEqual([]);
  });
});

describe('文案', () => {
  it('理由和要点不写“最优”“最佳”，“最少手数”只用在“一种最少手数的分法”里', () => {
    const texts = [
      ...(['pressPartner', 'extraHands', 'wasteBomb', 'feedLast', 'giftUnusable', 'giftTooBig', 'letThrough', 'giveWild', 'tooSmallBlock'] as FlawId[]).map((flaw) => flawText(flaw)),
      flawText('wasteBomb', { leading: true }),
      flawText('feedLast', { seat: 'enemy1', extra: 2 }),
      flawText('breakForReturn', { handsAfter: 7, cleanHands: 6, bombsLost: 1 }),
      flawText('breakForReturn', { handsAfter: 6, cleanHands: 6, bombsLost: 1 }),
      ...Object.values(TEAMPLAY_TAKEAWAYS),
    ];
    for (const text of texts) {
      for (const banned of ['最优', '最佳', '保证', '必胜']) expect(text, banned).not.toContain(banned);
      expect(text.replaceAll('一种最少手数的分法', ''), text).not.toContain('最少手数');
    }
  });

  it('拆组合但手数照样少一手时，只说重新组牌后少了炸弹', () => {
    expect(flawText('breakForReturn', { handsAfter: 6, cleanHands: 6, bombsLost: 1 })).toBe('还它要拆开组好的牌：剩下的牌照样少一手，但重新组牌后炸弹（含同花顺）少了 1 个');
  });

  it('多出几手的说法把这一手也算进去', () => {
    expect(flawText('extraHands', { extra: 1 })).toBe('要拆开组好的牌：按一种最少手数的分法算，连这一手在内要多出 1 手');
  });
});
