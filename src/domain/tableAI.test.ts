import { describe, expect, it } from 'vitest';
import { applyGameAction, createTableGame, getDealResult, openingState } from './guandanGame';
import type { GameAction } from './guandanGame';
import { classifyHand, createDeck, getPreferredPattern, RULESET_ID } from './guandanRules';
import { generatePlays } from './moveGenerator';
import { followsSaying, matchSayings } from './sayings';
import { selfPlay } from './selfPlay';
import { yieldToEventLoop } from './selfPlay.checks/runPart';
import { blockPlay, decideAction, isBombLike, planHand, preferLooseCards } from './tableAI';
import { explainIllegal, legalOptions, playChoices, reviewDeal } from './tableCoach';
import type { Card, GameLevel } from '@/types/guandan';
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

/** 四家手牌各自独立取牌（测试只看一两家，不在乎和别家重复）。 */
function table(options: {
  hands: Partial<Record<PlayerPosition, Card[]>>;
  current: PlayerPosition;
  last?: { player: PlayerPosition; cards: Card[] };
  level?: string;
}): GameState {
  const level = options.level ?? '2';
  const filler = (position: string) => hand('9:clubs', '9:diamonds', 'K:clubs').map((card) => ({ ...card, id: `${position}-${card.id}` }));
  const players = Object.fromEntries((['self', 'enemy1', 'teammate', 'enemy2'] as PlayerPosition[]).map((position) => {
    const cards = options.hands[position] ?? filler(position);
    return [position, { position, name: position, cards, cardCount: cards.length, isOut: false, finishOrder: 0 }];
  })) as GameState['players'];
  const last = options.last;
  return {
    players,
    table: {
      phase: 'playing',
      rulesetId: RULESET_ID,
      currentPlayer: options.current,
      lastHand: last ? { player: last.player, cards: last.cards, type: '', pattern: getPreferredPattern(classifyHand(last.cards, level).patterns, level) } : null,
      lastValidPlayer: last?.player ?? null,
      roundStarter: last?.player ?? options.current,
      passCount: 0,
      level,
    },
    history: [],
    selfIndex: 0,
  };
}

const many = (prefix: string, count: number): Card[] => Array.from({ length: count }, (_, index) => ({ ...hand('Q:clubs')[0], id: `${prefix}-${index}` }));

describe('牌桌规则：双下与名次', () => {
  it('同一队两人先后出完，这一副立刻结束；名次只排两人', () => {
    const state = table({ current: 'teammate', hands: { self: [], teammate: hand('5:clubs') } });
    state.players.self.isOut = true;
    state.players.self.finishOrder = 1;
    state.players.self.cardCount = 0;
    const result = applyGameAction(state, 'teammate', { type: 'play', cardIds: [state.players.teammate.cards[0].id!] });
    expect(result.valid).toBe(true);
    expect(result.state.table.phase).toBe('gameOver');
    const deal = getDealResult(result.state)!;
    expect(deal.order).toEqual(['self', 'teammate']);
    expect(deal.partnerFinish).toBe(2);
    expect(deal.winners).toBe('us');
    expect(deal.summary).toContain('双下');
  });

  it('两队各出完一人时继续打；第三个人出完后，剩下的人是末游', () => {
    const state = table({ current: 'enemy1', hands: { self: [], enemy1: hand('5:clubs') } });
    state.players.self.isOut = true;
    state.players.self.finishOrder = 1;
    state.players.self.cardCount = 0;
    state.players.teammate.cards = hand('A:clubs');
    state.players.teammate.cardCount = 1;
    const second = applyGameAction(state, 'enemy1', { type: 'play', cardIds: [state.players.enemy1.cards[0].id!] });
    expect(second.state.table.phase).toBe('playing');
    expect(second.state.players.enemy1.finishOrder).toBe(2);
    expect(second.state.table.currentPlayer).toBe('teammate');
    const third = applyGameAction(second.state, 'teammate', { type: 'play', cardIds: [second.state.players.teammate.cards[0].id!] });
    expect(third.valid).toBe(true);
    expect(third.state.table.phase).toBe('gameOver');
    expect(third.state.players.teammate.finishOrder).toBe(3);
    expect(third.state.players.enemy2.finishOrder).toBe(4);
    const deal = getDealResult(third.state)!;
    expect(deal.order).toEqual(['self', 'enemy1', 'teammate', 'enemy2']);
    expect(deal.winners).toBe('us');
    expect(deal.partnerFinish).toBe(3);
  });

  it('接风：出完的人那一手三家都过，由他的队友领出', () => {
    let state = table({ current: 'enemy1', hands: { enemy1: hand('5:clubs') } });
    const steps: [PlayerPosition, boolean][] = [['enemy1', true], ['teammate', false], ['enemy2', false], ['self', false]];
    for (const [position, plays] of steps) {
      expect(state.table.currentPlayer).toBe(position);
      const result = applyGameAction(state, position, plays ? { type: 'play', cardIds: [state.players[position].cards[0].id!] } : { type: 'pass' });
      expect(result.valid).toBe(true);
      state = result.state;
    }
    expect(state.players.enemy1.isOut).toBe(true);
    expect(state.table.lastHand).toBeNull();
    expect(state.table.currentPlayer).toBe('enemy2');
  });

  it('同一个种子发出同一副牌：四家各 27 张、108 张实体牌不重复', () => {
    const a = createTableGame(42);
    expect(createTableGame(42)).toEqual(a);
    const ids = Object.values(a.initialHands).flat().map((card) => card.id);
    expect(ids).toHaveLength(108);
    expect(new Set(ids).size).toBe(108);
    expect(Object.values(a.initialHands).every((cards) => cards.length === 27)).toBe(true);
  });
});

describe('电脑玩家的几条规则', () => {
  it('下家不急时，能压也不压队友的牌（除非这一手正好出完）；下家快出完且队友出小牌时用 A 以上顶住', () => {
    const state = table({ current: 'self', hands: { self: hand('A:spades', '3:clubs', '4:hearts'), enemy1: many('e1', 10) }, last: { player: 'teammate', cards: hand('8:clubs') } });
    const decision = decideAction(state, 'self');
    expect(decision.action.type).toBe('pass');
    expect(decision.reason).toContain('队友');
    const finishing = table({ current: 'self', hands: { self: hand('A:spades'), enemy1: many('e1', 10) }, last: { player: 'teammate', cards: hand('8:clubs') } });
    expect(decideAction(finishing, 'self').action.type).toBe('play');
    const urgentNext = table({ current: 'self', hands: { self: hand('A:spades', '3:clubs', '4:hearts'), enemy1: many('e1', 3), teammate: many('t', 8) }, last: { player: 'teammate', cards: hand('8:clubs') } });
    const blocked = decideAction(urgentNext, 'self');
    expect(blocked.play?.cards.map((card) => card.rank)).toEqual(['A']);
    expect(blocked.reason).toContain('队友出的是小单张');
    expect(blocked.reason).toContain('顶住');
  });

  it('队友只剩 1 张或 2 张时送小牌，但不送大牌（≥ A）、不拆炸弹、不用逢人配硬凑', () => {
    const state = table({ current: 'self', hands: { self: hand('5:clubs', '5:diamonds', '9:spades', 'K:hearts', 'K:clubs'), teammate: hand('A:clubs') } });
    const decision = decideAction(state, 'self');
    expect(decision.play?.pattern.type).toBe('single');
    expect(decision.play?.pattern.mainRank).toBe('5');

    // 队友剩 2 张：送最小的小对子
    const pairGift = table({ current: 'self', hands: { self: hand('4:clubs', '4:diamonds', '9:spades', 'K:hearts', 'K:clubs'), teammate: hand('A:clubs', 'A:diamonds') } });
    const pairDec = decideAction(pairGift, 'self');
    expect(pairDec.play?.pattern.type).toBe('pair');
    expect(pairDec.play?.pattern.mainRank).toBe('4');

    // 手里最小单张在炸弹里、其余只有 ≥ A 的大牌：不拆炸弹、不把 A/王当“送队友”的牌
    const bombHand = hand('3:clubs', '3:diamonds', '3:spades', '3:hearts', 'A:spades', 'JK:joker', 'A:clubs', 'A:diamonds');
    const noBombBreak = table({ current: 'self', hands: { self: bombHand, teammate: hand('8:clubs') } });
    const nbDec = decideAction(noBombBreak, 'self');
    expect(nbDec.play?.cards.every((card) => card.rank !== '3')).toBe(true);
    expect(nbDec.reason).not.toContain('送他走');

    // 队友报双时不用逢人配硬凑对子送
    const wildPairHand = hand('2:hearts', '5:clubs', '8:spades', '9:diamonds', '10:clubs');
    const noWildGift = table({ current: 'self', level: '2', hands: { self: wildPairHand, teammate: hand('8:clubs', '8:diamonds') } });
    expect(decideAction(noWildGift, 'self').play?.pattern.type).toBe('single');
  });

  it('上家或下家只剩 1 张时，有别的牌型就不领出单张；兜底也不拆炸弹', () => {
    const state = table({ current: 'self', hands: { self: hand('4:clubs', '9:spades', '9:hearts', 'K:clubs'), enemy1: hand('A:clubs') } });
    expect(decideAction(state, 'self').play?.pattern.type).not.toBe('single');
    const upperOne = table({ current: 'self', hands: { self: hand('4:clubs', '9:spades', '9:hearts', 'K:clubs'), enemy1: many('e1', 10), enemy2: hand('A:clubs') } });
    expect(decideAction(upperOne, 'self').play?.pattern.type).not.toBe('single');
    // 只有单张 + 一个炸弹，下家报单时出最大的散单张，不拆炸弹凑对子
    const singleAndBomb = hand('5:clubs', 'K:diamonds', '8:clubs', '8:diamonds', '8:spades', '8:hearts');
    const keepBomb = decideAction(table({ current: 'self', hands: { self: singleAndBomb, enemy1: hand('A:clubs') } }), 'self');
    expect(keepBomb.play?.pattern.type).toBe('single');
    expect(keepBomb.play?.pattern.mainRank).toBe('K');

    // 一家报单、一家报双，且手里只有单张和对子时，出最大的对子（有大王时出大王），不喂最小对子
    const onlySinglesPairs = hand('3:clubs', '3:diamonds', '5:clubs', '9:spades', '9:hearts', 'J:clubs');
    const bothFallback = decideAction(table({ current: 'self', hands: { self: onlySinglesPairs, enemy1: many('e1', 1), enemy2: many('e2', 2) } }), 'self');
    expect(bothFallback.play?.pattern.type).toBe('pair');
    expect(bothFallback.play?.pattern.mainRank).toBe('9');
    expect(bothFallback.reason).toContain('只能出单张或对子');
    expect(bothFallback.reason).toContain('最大的');
    const withBigJoker = hand('3:clubs', '3:diamonds', '9:spades', '9:hearts', 'JK:joker');
    const jokerFallback = decideAction(table({ current: 'self', hands: { self: withBigJoker, enemy1: many('e1', 1), enemy2: many('e2', 2) } }), 'self');
    expect(jokerFallback.play?.pattern.type).toBe('single');
    expect(jokerFallback.play?.pattern.mainRank).toBe('JK');
  });

  it('普通跟牌保持余牌规划炸弹数不减少（截断前过滤拆炸弹候选且不误报只有炸弹能压）；炸弹对齐炸五不炸四、打七不打八', () => {
    // 非紧急：四张 K 炸弹 + 对 7 + 对 5 + 对 3（规划 4 手含 1 炸弹）。拆一张 K 跟单张 10 后剩三带二+两对（总手数仍 4 手、extra=0），但炸弹数减少，必须跳过！
    const bombAndPairs = hand('K:clubs', 'K:diamonds', 'K:spades', 'K:hearts', '7:clubs', '7:diamonds', '5:spades', '5:hearts', '3:clubs', '3:diamonds');
    const calmFollow = decideAction(table({ current: 'self', hands: { self: bombAndPairs, enemy2: many('e2', 15) }, last: { player: 'enemy2', cards: hand('10:clubs') } }), 'self');
    expect(calmFollow.action.type).toBe('pass');
    expect(calmFollow.reason).not.toContain('只有炸弹能压');
    expect(calmFollow.reason).toContain('拆炸弹');

    // 固定反例（应修 1）：黑桃同花顺 4–8 + 对 9 + 对 3 + 对 J，上家出 ♥3。前 5 个候选是 4–8，不能截断漏掉第 6 个单张 9！
    const flushAndPairs = hand('4:spades', '5:spades', '6:spades', '7:spades', '8:spades', '9:clubs', '9:diamonds', '3:clubs', '3:diamonds', 'J:clubs', 'J:diamonds');
    const flushCalm = decideAction(table({ current: 'self', hands: { self: flushAndPairs, enemy2: many('e2', 12) }, last: { player: 'enemy2', cards: hand('3:hearts') } }), 'self');
    expect(flushCalm.action.type).toBe('pass');
    expect(flushCalm.reason).not.toContain('只有炸弹能压');
    expect(flushCalm.reason).toContain('单张 9');
    const flushUrgent = decideAction(table({ current: 'self', hands: { self: flushAndPairs, enemy2: many('e2', 1) }, last: { player: 'enemy2', cards: hand('3:hearts') } }), 'self');
    expect(flushUrgent.play?.pattern.type).toBe('single');
    expect(flushUrgent.play?.pattern.mainRank).toBe('9');

    // R1 固定反例（同签名不同带牌/逢人配替法）：黑桃同花顺 4–8 + ♣6 + 三张 K + 三张 A + 大王，打 2，上家出 333+99 剩 12 张，能用 KKK+AA 保留同花顺
    const fullHouseFlush = hand('4:spades', '5:spades', '6:spades', '7:spades', '8:spades', '6:clubs', 'K:clubs', 'K:diamonds', 'K:hearts', 'A:clubs', 'A:diamonds', 'A:spades', 'JK:joker');
    const fhFollow = decideAction(table({ current: 'self', level: '2', hands: { self: fullHouseFlush, enemy2: many('e2', 12) }, last: { player: 'enemy2', cards: hand('3:clubs', '3:diamonds', '3:hearts', '9:clubs', '9:diamonds') } }), 'self');
    expect(fhFollow.reason).not.toContain('拆炸弹');
    expect(fhFollow.reason).toContain('三带二（三张 K）');

    // R5 & S7 固定反例（真拆牌路径：原规划 4 手为钢板 J–Q + 三张 A + 顺子 3–7 + 单 6，不含三带二；
    // generatePlays 按小闲对子优先先给三张 Q 带对 6（拆顺子多出 3 手），必须经 evaluateSignaturePlays 找到三张 Q 带对 A（多出 1 手）拦截）
    const r5Hand = hand('J:clubs', 'J:diamonds', 'J:spades', 'Q:clubs', 'Q:diamonds', 'Q:spades', 'A:spades', 'A:diamonds', 'A:clubs', '3:clubs', '4:diamonds', '5:spades', '6:clubs', '7:diamonds', '6:hearts');
    const r5Plan = planHand(r5Hand, '10');
    expect(r5Plan.some((item) => item.pattern.type === 'tripleWithPair')).toBe(false);
    const r5Follow = decideAction(table({ current: 'self', level: '10', hands: { self: r5Hand, enemy2: many('e2', 6) }, last: { player: 'enemy2', cards: hand('5:clubs', '5:diamonds', '5:hearts', '10:clubs', '10:diamonds') } }), 'self');
    expect(r5Follow.action.type).toBe('play');
    expect(r5Follow.play?.pattern.type).toBe('tripleWithPair');
    expect(r5Follow.play?.cards.every((card) => card.rank !== '6')).toBe(true);
    const r5Used = new Set(r5Follow.play!.cards.map((card) => card.id));
    expect(planHand(r5Hand.filter((card) => !r5Used.has(card.id)), '10').length + 1 - r5Plan.length).toBe(1);

    // R7 固定反例（双同花顺重叠点数，与手牌排列顺序无关）：
    // 打 2，♣4–♣8 + ♠4–♠8 + ♠3，上家出 ♦7 剩 4 张；无论 ♣8 在前还是 ♠8 在前，都必须出 ♠8 以保留 ♠3–♠7 与 ♣4–♣8 两个同花顺
    const flushOrder1 = hand('4:clubs', '5:clubs', '6:clubs', '7:clubs', '8:clubs', '4:spades', '5:spades', '6:spades', '7:spades', '8:spades', '3:spades');
    const flushOrder2 = [...flushOrder1].reverse();
    for (const ordered of [flushOrder1, flushOrder2]) {
      const dec = decideAction(table({ current: 'self', level: '2', hands: { self: ordered, enemy2: many('e2', 4) }, last: { player: 'enemy2', cards: hand('7:diamonds') } }), 'self');
      expect(dec.action.type).toBe('play');
      expect(dec.play?.cards.map((card) => `${card.suit}:${card.rank}`)).toEqual(['spades:8']);
      const used = new Set(dec.play!.cards.map((card) => card.id));
      const leftBombs = planHand(ordered.filter((card) => !used.has(card.id)), '2').filter((item) => isBombLike(item.pattern)).length;
      expect(leftBombs).toBe(2);
    }

    // S4 固定反例（真正验证普通牌跟牌动用原规划炸弹实体牌后，余牌重新规划仍保住同等炸弹数）：
    // 打 2，五张 K 炸弹 + ♣3 + ♦7，上家出单张 Q 后剩 1 张：拆出一张 K 拦，余牌仍留四张 K 炸弹（1 -> 1）
    const fiveKHand: Card[] = [
      ...hand('K:clubs', 'K:diamonds', 'K:spades', 'K:hearts', '3:clubs', '7:diamonds'),
      { id: 'deck-1:clubs:K', rank: 'K', suit: 'clubs' },
    ];
    const fiveKPlan = planHand(fiveKHand, '2');
    const fiveKBeforeBombs = fiveKPlan.filter((item) => isBombLike(item.pattern)).length;
    const fiveKOrigBombIds = new Set(fiveKPlan.filter((item) => isBombLike(item.pattern)).flatMap((item) => item.cards.map((card) => card.id)));
    expect(fiveKBeforeBombs).toBe(1);
    const fiveKFollow = decideAction(table({ current: 'self', level: '2', hands: { self: fiveKHand, enemy2: many('e2', 1) }, last: { player: 'enemy2', cards: hand('Q:clubs') } }), 'self');
    expect(fiveKFollow.action.type).toBe('play');
    expect(fiveKFollow.play?.pattern.type).toBe('single');
    expect(isBombLike(fiveKFollow.play!.pattern)).toBe(false);
    expect(fiveKFollow.play!.cards.some((card) => fiveKOrigBombIds.has(card.id))).toBe(true);
    const fiveKUsed = new Set(fiveKFollow.play!.cards.map((card) => card.id));
    const fiveKAfterBombs = planHand(fiveKHand.filter((card) => !fiveKUsed.has(card.id)), '2').filter((item) => isBombLike(item.pattern)).length;
    expect(fiveKAfterBombs).toBe(1);

    // 炸五不炸四：对手剩 4 张、自己还有 4 手（炸完不能一手出完），按口诀先不炸
    const bombHand = () => hand('7:clubs', '7:diamonds', '7:spades', '7:hearts', '3:clubs', '5:diamonds', '9:spades');
    const fourLeft = decideAction(table({ current: 'self', hands: { self: bombHand(), enemy2: many('e2', 4) }, last: { player: 'enemy2', cards: hand('A:spades') } }), 'self');
    expect(fourLeft.action.type).toBe('pass');
    expect(fourLeft.reason).toContain('炸五不炸四');

    // 对手剩 4 张但自己炸完一手出完：照炸，且理由写明炸完一手出完
    const bombAndOne = hand('7:clubs', '7:diamonds', '7:spades', '7:hearts', 'K:clubs', 'K:diamonds');
    const fourFinish = decideAction(table({ current: 'self', hands: { self: bombAndOne, enemy2: many('e2', 4) }, last: { player: 'enemy2', cards: hand('A:spades') } }), 'self');
    expect(fourFinish.play?.pattern.type).toBe('bomb');
    expect(fourFinish.reason).toContain('炸完一手就能出完');

    // 打七不打八：对手剩 7 张用炸弹拦，剩 8 张（自己 > 3 手）先留炸弹
    const sevenLeft = decideAction(table({ current: 'self', hands: { self: bombHand(), enemy2: many('e2', 7) }, last: { player: 'enemy2', cards: hand('A:spades') } }), 'self');
    expect(sevenLeft.play?.pattern.type).toBe('bomb');
    const eightLeft = decideAction(table({ current: 'self', hands: { self: bombHand(), enemy2: many('e2', 8) }, last: { player: 'enemy2', cards: hand('A:spades') } }), 'self');
    expect(eightLeft.action.type).toBe('pass');

    // 枪打头一顺：对手本副第一手顺子、只有炸弹压得住、剩 ≥ 5 张（且不是剩 8 张留炸弹）时照炸
    const straightCards = hand('3:clubs', '4:diamonds', '5:spades', '6:clubs', '7:diamonds');
    const firstStraightState = table({ current: 'self', hands: { self: bombHand(), enemy2: many('e2', 12) }, last: { player: 'enemy2', cards: straightCards } });
    firstStraightState.history.push({ player: 'enemy2', action: 'play', cards: straightCards, pattern: firstStraightState.table.lastHand!.pattern });
    const bombFirstStraight = decideAction(firstStraightState, 'self');
    expect(bombFirstStraight.play?.pattern.type).toBe('bomb');
    expect(bombFirstStraight.reason).toContain('枪打头一顺');
    // 第二手顺子且对手还多：不再按头一顺炸
    const secondStraightState = structuredClone(firstStraightState);
    secondStraightState.history.unshift({ player: 'enemy1', action: 'play', cards: straightCards, pattern: firstStraightState.table.lastHand!.pattern });
    expect(decideAction(secondStraightState, 'self').action.type).toBe('pass');
  });

  it('对手快出完时用炸弹拦；对手还多时留着炸弹', () => {
    const bombHand = () => hand('7:clubs', '7:diamonds', '7:spades', '7:hearts', '3:clubs', '4:diamonds', '6:spades');
    const urgent = table({ current: 'self', hands: { self: bombHand(), enemy2: hand('5:clubs', '6:clubs') }, last: { player: 'enemy2', cards: hand('A:spades') } });
    expect(decideAction(urgent, 'self').play?.pattern.type).toBe('bomb');
    const calm = table({ current: 'self', hands: { self: bombHand(), enemy2: many('e2', 20) }, last: { player: 'enemy2', cards: hand('A:spades') } });
    const decision = decideAction(calm, 'self');
    expect(decision.action.type).toBe('pass');
    expect(decision.reason).toContain('只有炸弹能压');
  });

  it('只剩炸弹时按炸弹大小先出小的：4 张 A 比 6 张 3 小', () => {
    const cards = hand('3:clubs', '3:clubs', '3:diamonds', '3:diamonds', '3:spades', '3:spades', 'A:clubs', 'A:diamonds', 'A:spades', 'A:hearts');
    const decision = decideAction(table({ current: 'self', hands: { self: cards } }), 'self');
    expect(decision.play?.pattern).toMatchObject({ type: 'bomb', cardCount: 4, mainRank: 'A' });
    expect(decision.reason).toContain('先出小的');
  });

  it('对手刚出完时看接风的搭档还剩几张，理由不说“0 张”', () => {
    const cards = hand('7:diamonds', '7:clubs', '9:hearts', '9:spades', '4:clubs', '4:spades');
    const state = table({ current: 'self', hands: { self: cards, enemy2: [], enemy1: many('e1', 20) }, last: { player: 'enemy2', cards: hand('6:spades') } });
    state.players.enemy2.isOut = true;
    state.players.enemy2.finishOrder = 1;
    const calm = decideAction(state, 'self');
    expect(calm.action.type).toBe('pass');
    expect(calm.reason).toContain('上家已出完，不压就由下家接风，他还有 20 张');
    expect(calm.reason).not.toMatch(/(^|\D)0 张/);
    state.players.enemy1.cards = hand('5:clubs', '6:clubs');
    state.players.enemy1.cardCount = 2;
    const urgent = decideAction(state, 'self');
    expect(urgent.action.type).toBe('play');
    expect(urgent.reason).toContain('下家接风，他只剩 2 张');
  });

  it('对手快出完但拆牌代价太大又没炸弹时，理由不说“不急”，并说清多出几手', () => {
    const cards = hand('3:clubs', '4:diamonds', '5:spades', '6:hearts', '7:clubs', '7:diamonds');
    const state = table({ current: 'self', hands: { self: cards, enemy2: many('e2', 5) }, last: { player: 'enemy2', cards: hand('5:hearts', '5:diamonds') } });
    const decision = decideAction(state, 'self');
    expect(decision.action.type).toBe('pass');
    expect(decision.reason).toContain('上家只剩 5 张');
    expect(decision.reason).toContain('多出 3 手');
    expect(decision.reason).not.toContain('不急');
  });

  it('下家快出完：规划里只有他能接的牌型时拆出别的；真的只能出单张才出最大的', () => {
    const pairs = table({ current: 'self', hands: { self: hand('5:clubs', '5:spades', '9:hearts', '9:clubs'), enemy1: hand('A:clubs', 'A:spades') } });
    const split = decideAction(pairs, 'self');
    expect(split.play?.pattern.type).toBe('single');
    expect(split.reason).toContain('拆出');
    const singles = table({ current: 'self', hands: { self: hand('3:clubs', '5:spades', '9:hearts'), enemy1: hand('A:clubs') } });
    const only = decideAction(singles, 'self');
    expect(only.play?.pattern.mainRank).toBe('9');
    expect(only.reason).toContain('只能出单张');
  });

  it('对手只剩 1–2 张时，能压就压（怎么拆都要拦）', () => {
    const cards = hand('7:diamonds', '7:clubs', '9:hearts', '9:spades', '4:clubs', '4:spades');
    const state = table({ current: 'self', hands: { self: cards, enemy2: hand('5:clubs', '8:clubs') }, last: { player: 'enemy2', cards: hand('6:spades') } });
    expect(decideAction(state, 'self').action.type).toBe('play');
  });

  it('能压但要拆牌时先过，理由里说清楚能用什么压', () => {
    const cards = hand('7:diamonds', '7:clubs', '9:hearts', '9:spades', '4:clubs', '4:spades');
    const state = table({ current: 'self', hands: { self: cards, enemy2: many('e2', 20) }, last: { player: 'enemy2', cards: hand('6:spades') } });
    const decision = decideAction(state, 'self');
    expect(decision.action.type).toBe('pass');
    expect(decision.reason).toContain('能用 单张 7 压');
  });

  it('跟单张时不拆同花顺：用多出来的那张同点数牌', () => {
    const cards = hand('6:spades', '7:spades', '8:spades', '9:spades', '10:spades', '6:clubs');
    const plan = planHand(cards, '2');
    const single6 = generatePlays(cards, '2').find((play) => play.pattern.type === 'single' && play.pattern.mainRank === '6')!;
    const chosen = preferLooseCards({ ...single6, cards: [cards[0]], pattern: getPreferredPattern(classifyHand([cards[0]], '2').patterns, '2')! }, cards, plan, '2');
    expect(chosen.cards[0].suit).toBe('clubs');
    const state = table({ current: 'self', hands: { self: cards, enemy2: many('e2', 20) }, last: { player: 'enemy2', cards: hand('5:hearts') } });
    const decision = decideAction(state, 'self');
    expect(decision.play?.cards.map((card) => card.suit)).toEqual(['clubs']);
  });

  describe('顶牌：上家出小牌、下家快出完时用 A 以上顶住', () => {
    const level = '5';
    const block = (self: Card[], last: Card[], counts: { enemy1?: number; teammate?: number; level?: GameLevel } = {}) => {
      const state = table({
        level: counts.level ?? level,
        current: 'self',
        hands: { self, enemy1: many('e1', counts.enemy1 ?? 3), teammate: many('t', counts.teammate ?? 8), enemy2: many('e2', 10) },
        last: { player: 'enemy2', cards: last },
      });
      return decideAction(state, 'self');
    };
    const singles = () => hand('6:clubs', '9:diamonds', 'K:hearts', 'A:spades');

    it('下家剩 3 张：不用 6、9、K 跟，用 A 顶，理由说清楚', () => {
      const decision = block(singles(), hand('4:clubs'));
      expect(decision.play?.cards.map((card) => card.rank)).toEqual(['A']);
      expect(decision.reason).toBe('下家只剩 3 张，上家出的是小单张，用 单张 A 顶住，别让下家顺手走小牌。');
    });

    it('边界：下家 5 张顶、6 张不顶；队友剩 2 张不顶、3 张顶', () => {
      expect(block(singles(), hand('4:clubs'), { enemy1: 5 }).play?.cards[0].rank).toBe('A');
      expect(block(singles(), hand('4:clubs'), { enemy1: 6 }).play?.cards[0].rank).toBe('6');
      expect(block(singles(), hand('4:clubs'), { teammate: 2 }).play?.cards[0].rank).toBe('6');
      expect(block(singles(), hand('4:clubs'), { teammate: 3 }).play?.cards[0].rank).toBe('A');
    });

    it('上家出的不是 2–10 的小牌（J、级牌）不顶', () => {
      expect(block(singles(), hand('J:clubs')).play?.cards[0].rank).toBe('K');
      expect(block(hand('6:clubs', '9:diamonds', 'A:spades', 'K:hearts', 'J:hearts'), hand('5:clubs')).play?.cards[0].rank).not.toBe('A');
    });

    it('下家出的牌不顶（顶的是上家的小牌）', () => {
      const state = table({
        level,
        current: 'self',
        hands: { self: singles(), enemy1: many('e1', 3), teammate: many('t', 8), enemy2: many('e2', 3) },
        last: { player: 'enemy1', cards: hand('4:clubs') },
      });
      expect(decideAction(state, 'self').reason).not.toContain('顶住');
    });

    it('对子用 A 对顶；级牌单张也算 A 以上', () => {
      const pairs = hand('7:clubs', '7:diamonds', 'A:spades', 'A:hearts', '9:clubs');
      expect(block(pairs, hand('4:clubs', '4:diamonds')).play?.cards.map((card) => card.rank)).toEqual(['A', 'A']);
      expect(block(hand('6:clubs', '9:diamonds', 'K:hearts', '5:spades'), hand('4:clubs')).play?.cards.map((card) => card.rank)).toEqual(['5']);
    });

    it('先挑不用拆的：有对 A 又有一张闲着的级牌时，出级牌顶，不拆对 A', () => {
      const decision = block(hand('A:hearts', 'A:spades', '5:clubs', '7:diamonds', '9:clubs'), hand('4:clubs'));
      expect(decision.play?.cards.map((card) => `${card.rank}:${card.suit}`)).toEqual(['5:clubs']);
      expect(decision.reason).toContain('用 单张 5（级牌） 顶住');
      const bothSplit = block(hand('A:hearts', 'A:spades', '5:clubs', '5:diamonds', '7:diamonds', '9:clubs'), hand('4:clubs'));
      expect(bothSplit.play?.cards[0].rank, '对 A 和对级牌都要拆、剩的手数一样时挑小的 A').toBe('A');
    });

    it('比的是剩下的牌重新组好后的手数：A 与级牌都能让余牌组成一手时挑小的 A', () => {
      expect(block(hand('A:spades', '2:clubs', '3:diamonds', '4:hearts', '5:clubs', '6:spades'), hand('4:clubs'), { level: '6' }).play?.cards[0].rank).toBe('A');
    });

    it('下家张数不够接这一手（剩 1 张、上家出对子）时不顶', () => {
      const pairs = hand('7:clubs', '7:diamonds', 'A:spades', 'A:hearts', '9:clubs');
      expect(block(pairs, hand('4:clubs', '4:diamonds'), { enemy1: 1 }).play?.cards.map((card) => card.rank)).toEqual(['7', '7']);
      expect(block(pairs, hand('4:clubs', '4:diamonds'), { enemy1: 2 }).play?.cards.map((card) => card.rank)).toEqual(['A', 'A']);
    });

    it('按实体牌逐对试：两张同花色的级牌也能顶，不拆同花顺', () => {
      const own = hand('Q:diamonds', '2:clubs', '6:clubs', 'Q:spades', '6:diamonds', 'A:spades', '3:clubs', '6:hearts', '5:clubs', '6:diamonds', 'A:clubs');
      const state = table({
        level: '6',
        current: 'self',
        hands: { self: own, enemy1: many('e1', 3), teammate: many('t', 8), enemy2: many('e2', 10) },
        last: { player: 'enemy2', cards: hand('4:spades', '4:hearts') },
      });
      const chosen = blockPlay(state, 'self')!;
      expect(chosen.pattern.type).toBe('pair');
      const used = new Set(chosen.cards.map((card) => card.id));
      const bombsOf = (cards: Card[]) => planHand(cards, '6').filter((play) => isBombLike(play.pattern)).length;
      expect(bombsOf(own.filter((card) => !used.has(card.id)))).toBeGreaterThanOrEqual(bombsOf(own));
      expect(decideAction(state, 'self').play?.cards.map((card) => card.id)).toEqual(chosen.cards.map((card) => card.id));
    });

    it('不用逢人配顶，不拆炸弹顶', () => {
      const wildOnly = block(hand('6:clubs', '9:diamonds', 'K:hearts', '5:hearts'), hand('4:clubs'));
      expect(wildOnly.reason).not.toContain('顶住');
      const bombAces = block(hand('A:spades', 'A:hearts', 'A:clubs', 'A:diamonds', '9:clubs', 'K:clubs'), hand('4:clubs'));
      expect(bombAces.play?.cards.map((card) => card.rank)).toEqual(['9']);
    });
  });
});

describe('教练功能', () => {
  it('不合法的出牌给出人话原因', () => {
    const state = table({ current: 'self', hands: { self: hand('5:clubs', '9:spades', '9:hearts', '4:clubs') }, last: { player: 'enemy2', cards: hand('8:clubs') } });
    const [five, nineA, nineB, four] = state.players.self.cards.map((card) => card.id!);
    expect(explainIllegal(state, { type: 'play', cardIds: [five] })).toContain('压不住');
    expect(explainIllegal(state, { type: 'play', cardIds: [nineA, nineB] })).toContain('牌型不同');
    expect(explainIllegal(state, { type: 'play', cardIds: [five, four] })).toContain('不成牌型');
    expect(explainIllegal(state, { type: 'play', cardIds: [nineA] })).toBeNull();
    const leading = table({ current: 'self', hands: { self: hand('5:clubs') } });
    expect(explainIllegal(leading, { type: 'pass' })).toContain('领出不能过');
    const notYours = table({ current: 'enemy1', hands: { self: hand('5:clubs') } });
    expect(explainIllegal(notYours, { type: 'pass' })).not.toContain('领出');
  });

  it('“现在能出什么”按牌型分组，跟牌时只列能压的', () => {
    const state = table({ current: 'self', hands: { self: hand('5:clubs', '9:spades', '9:hearts', 'K:clubs') }, last: { player: 'enemy2', cards: hand('8:clubs') } });
    const groups = legalOptions(state);
    expect(groups.map((group) => group.type)).toEqual(['single']);
    expect(groups[0].plays.map((play) => play.pattern.mainRank)).toEqual(['9', 'K']);
  });

  it('逢人配有多种用法时列出可选的牌型', () => {
    const state = table({ current: 'self', level: '2', hands: { self: hand('2:hearts', '3:clubs', '4:clubs', '5:clubs', '6:clubs') } });
    const choices = playChoices(state, state.players.self.cards.map((card) => card.id!));
    expect(choices.map((pattern) => pattern.type)).toContain('straightFlush');
    expect(choices.length).toBeGreaterThan(1);
  });

  it('逢人配几种读法牌力一样时只列一种（3 3 3 + 两张红桃 2 当任何对子都一样大）', () => {
    const state = table({ current: 'self', level: '2', hands: { self: hand('3:clubs', '3:diamonds', '3:spades', '2:hearts', '2:hearts') } });
    const ids = state.players.self.cards.map((card) => card.id!);
    const full = playChoices(state, ids).filter((pattern) => pattern.type === 'tripleWithPair');
    expect(full.filter((pattern) => pattern.mainRank === '3')).toHaveLength(1);
  });

  function replay(start: GameState, actions: [PlayerPosition, 'pass' | string[]][]) {
    let state = start;
    for (const [position, action] of actions) {
      const result = applyGameAction(state, position, action === 'pass' ? { type: 'pass' } : { type: 'play', cardIds: action });
      expect(result.valid, `${position} ${String(action)}`).toBe(true);
      state = result.state;
    }
    return reviewDeal({ seed: 0, level: '2', initialHands: { self: [], enemy1: [], teammate: [], enemy2: [] }, leader: start.table.currentPlayer, state }, start);
  }

  it('复盘：压队友会被标出，但下家快出完时压队友不算错', () => {
    const selfCards = () => hand('A:spades', '3:clubs', '4:hearts');
    const calm = table({ current: 'self', hands: { self: selfCards(), enemy1: many('e1', 20) }, last: { player: 'teammate', cards: hand('8:clubs') } });
    expect(replay(calm, [['self', [calm.players.self.cards[0].id!]]]).notes.some((item) => item.text.includes('压了队友'))).toBe(true);
    const close = table({ current: 'self', hands: { self: selfCards(), enemy1: hand('5:clubs', '6:clubs') }, last: { player: 'teammate', cards: hand('8:clubs') } });
    expect(replay(close, [['self', [close.players.self.cards[0].id!]]]).notes.some((item) => item.text.includes('压了队友'))).toBe(false);
  });

  it('复盘：下家只剩 1 张时出小单张会被标出，出大王不会（单张压不住大王）', () => {
    const start = () => table({ current: 'self', hands: { self: hand('JK:joker', '3:clubs', '9:clubs', '9:diamonds'), enemy1: hand('A:clubs') } });
    const flagged = (index: number) => {
      const state = start();
      return replay(state, [['self', [state.players.self.cards[index].id!]]]).notes.some((item) => item.text.includes('先别出单张'));
    };
    expect(flagged(1)).toBe(true);
    expect(flagged(0)).toBe(false);
  });

  it('复盘：只有对手快出完、能用炸弹压却过了，才说“炸弹没用上”（对手剩 4 张且自己无法炸完收尾时不批评）', () => {
    const bombHand = () => hand('7:clubs', '7:diamonds', '7:spades', '7:hearts', '3:clubs', '4:diamonds', '9:spades');
    const missed = (enemyCards: Card[]) => {
      const start = table({ current: 'self', hands: { self: bombHand(), enemy2: enemyCards }, last: { player: 'enemy2', cards: hand('A:spades') } });
      return replay(start, [['self', 'pass']]).notes.some((item) => item.text.includes('没用上'));
    };
    expect(missed(many('e2', 5))).toBe(true);
    expect(missed(many('e2', 7))).toBe(true);
    expect(missed(many('e2', 4)), '按炸五不炸四，剩 4 张且炸完不能一手出完时不批评').toBe(false);
    expect(missed(many('e2', 8))).toBe(false);
    expect(missed(many('e2', 20))).toBe(false);
    const wildOnly = table({ current: 'self', hands: { self: hand('5:clubs', '5:diamonds', '5:spades', '5:hearts', '2:hearts', '9:clubs'), enemy2: many('e2', 4) },
      last: { player: 'enemy2', cards: hand('3:clubs', '3:diamonds', '3:spades', '3:hearts', '3:clubs') } });
    // 只有带上红桃 2 的 5 张炸弹才压得住 5 张 3；红桃 2 后来用掉了，剩下的 4 张 5 本来就压不住，不该挨批。
    const passRound: [PlayerPosition, 'pass'][] = [['self', 'pass'], ['enemy1', 'pass'], ['teammate', 'pass']];
    const kept = replay(wildOnly, passRound);
    expect(kept.notes.some((item) => item.text.includes('没用上'))).toBe(true);
    const spent = replay(wildOnly, [...passRound, ['enemy2', [wildOnly.players.enemy2.cards[0].id!]], ['self', [wildOnly.players.self.cards[4].id!]]]);
    expect(spent.notes.some((item) => item.text.includes('没用上'))).toBe(false);
    const neverChance = table({ current: 'self', hands: { self: bombHand() } });
    expect(replay(neverChance, [['self', [neverChance.players.self.cards[4].id!]]]).notes.some((item) => item.text.includes('没用上'))).toBe(false);
  });

  it('复盘口诀对照：领出时下家剩 6 张出了对子，记“逢六出三”没照做；“七张八张”不收', () => {
    const plain = () => hand('5:clubs', '5:diamonds', '5:spades', '8:clubs', '8:diamonds', 'J:clubs', 'J:diamonds', 'K:spades', 'K:hearts');
    const six = table({ current: 'self', hands: { self: plain(), enemy1: many('e1', 6) } });
    const review = replay(six, [['self', [six.players.self.cards[3].id!, six.players.self.cards[4].id!]]]);
    expect(review.sayings).toHaveLength(1);
    expect(review.sayings[0]).toMatchObject({ index: 0, id: 'six', situation: '下家只剩 6 张，轮到你领出', advice: '出三张或三带二', followed: false });
    expect(review.sayings[0].actual?.pattern.type).toBe('pair');
    const followed = replay(six, [['self', six.players.self.cards.slice(0, 5).map((card) => card.id!)]]);
    expect(followed.sayings.map((item) => [item.id, item.followed])).toEqual([['six', true]]);
    const seven = table({ current: 'self', hands: { self: plain(), enemy1: many('e1', 7) } });
    expect(replay(seven, [['self', [seven.players.self.cards[3].id!, seven.players.self.cards[4].id!]]]).sayings).toEqual([]);
  });

  it('复盘口诀对照：上家出完剩 5 张、只有炸弹压得住，过了记没照做、炸了记照做；炸完正好出完不收', () => {
    const withBomb = () => hand('6:clubs', '6:diamonds', '6:spades', '6:hearts', 'K:clubs', 'K:diamonds', '4:clubs', '9:spades');
    const start = () => table({ current: 'self', hands: { self: withBomb(), enemy2: many('e2', 5) }, last: { player: 'enemy2', cards: hand('A:clubs', 'A:diamonds') } });
    const passed = replay(start(), [['self', 'pass']]);
    expect(passed.sayings).toEqual([expect.objectContaining({ index: 0, id: 'bomb5not4', advice: '拦住他，能压就压，只有炸弹能压也要炸', followed: false })]);
    expect(passed.sayings[0].actual).toBeUndefined();
    const bombed = start();
    expect(replay(bombed, [['self', bombed.players.self.cards.slice(0, 4).map((card) => card.id!)]]).sayings.map((item) => item.followed)).toEqual([true]);
    const onlyBomb = table({ current: 'self', hands: { self: hand('6:clubs', '6:diamonds', '6:spades', '6:hearts'), enemy2: many('e2', 5) }, last: { player: 'enemy2', cards: hand('A:clubs', 'A:diamonds') } });
    expect(replay(onlyBomb, [['self', onlyBomb.players.self.cards.map((card) => card.id!)]]).sayings).toEqual([]);
  });

  it('复盘口诀对照：整副重放时步号、实际出牌、照没照口诀都与原局一致', async () => {
    for (let seed = 0; seed < 10; seed += 1) {
      const { game } = selfPlay(seed);
      const { sayings } = reviewDeal(game);
      const history = game.state.history;
      for (const item of sayings) {
        const entry = history[item.index];
        expect(entry.player, `种子 ${seed} 第 ${item.index + 1} 步`).toBe('self');
        expect(item.actual?.cards.map((card) => card.id) ?? 'pass').toEqual(entry.action === 'pass' ? 'pass' : entry.cards?.map((card) => card.id));
      }
      let state = openingState(game);
      for (const [index, entry] of history.entries()) {
        if (entry.player === 'self') {
          const play = entry.action === 'pass' ? undefined : { cards: entry.cards ?? [], pattern: entry.pattern! };
          const expected = matchSayings(state, 'self').flatMap((scene) => {
            const followed = followsSaying(scene, play, state.players.self.cardCount, game.level);
            return followed === null ? [] : [[index, scene.id, followed]];
          });
          expect(sayings.filter((item) => item.index === index).map((item) => [item.index, item.id, item.followed]), `种子 ${seed} 第 ${index + 1} 步`).toEqual(expected);
        }
        const action: GameAction = entry.action === 'pass'
          ? { type: 'pass' }
          : { type: 'play', cardIds: (entry.cards ?? []).map((card) => card.id ?? ''), patternType: entry.pattern?.type, wildAssignments: entry.pattern?.wildAssignments };
        state = applyGameAction(state, entry.player, action).state;
      }
      await yieldToEventLoop();
    }
    const { game } = selfPlay(0);
    expect(reviewDeal(game).sayings.some((item) => item.id === 'partner' && item.followed && !item.actual)).toBe(true);
  }, 120_000);

  it('复盘：从种子重放 50 副都和原局一致，最多标 3 处；照提示出牌时复盘不会反过来批评', async () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      const report = selfPlay(seed);
      const review = reviewDeal(report.game);
      expect(review.steps).toHaveLength(report.game.state.history.length);
      expect(review.notes.length).toBeLessThanOrEqual(3);
      for (const item of review.notes) expect(item.text, `种子 ${seed}`).toContain('单牌走不掉');
      await yieldToEventLoop();
    }
  }, 120_000);

  it('复盘讲解：开局分法用完 27 张；照提示出牌时每次都“和建议一样”；关键时刻记下出完的人', async () => {
    for (let seed = 1; seed <= 10; seed += 1) {
      const report = selfPlay(seed);
      const review = reviewDeal(report.game);
      expect(review.opening.plan.flatMap((play) => play.cards)).toHaveLength(27);
      expect(review.opening.text).toContain(`可以分成 ${review.opening.plan.length} 手`);
      const selfSteps = review.steps.filter((step) => step.player === 'self').length;
      expect(review.decisions).toHaveLength(selfSteps);
      expect(review.decisions.every((item) => item.agrees && !item.impact)).toBe(true);
      let held = new Set(report.game.initialHands.self.map((card) => card.id));
      for (const item of review.decisions) {
        for (const step of review.steps.slice(0, item.index)) {
          if (step.player === 'self') step.play?.cards.forEach((card) => held.delete(card.id));
        }
        const shown = item.planBefore.flatMap((play) => play.cards.map((card) => card.id));
        expect(new Set(shown)).toEqual(held);
        expect(shown).toHaveLength(review.steps[item.index].cardsBefore);
        held = new Set(report.game.initialHands.self.map((card) => card.id));
      }
      expect(review.summary).toContain(`${selfSteps} 次决定，${selfSteps} 次和教练建议一样`);
      const finishers = Object.values(report.game.state.players).filter((player) => player.cards.length === 0).length;
      expect(review.moments.filter((item) => item.text.includes('出完，拿到'))).toHaveLength(finishers);
      await yieldToEventLoop();
    }
  }, 120_000);

  it('复盘讲解：和建议不同时给出建议的牌、理由和手数对比；接风记为关键时刻', () => {
    const start = table({ current: 'self', hands: { self: hand('A:spades', '3:clubs', '4:hearts'), enemy1: many('e1', 20) }, last: { player: 'teammate', cards: hand('8:clubs') } });
    const review = replay(start, [['self', [start.players.self.cards[0].id!]]]);
    const decision = review.decisions[0];
    expect(decision.agrees).toBe(false);
    expect(decision.situation).toContain('队友出了 单张 8');
    expect(decision.suggested).toBeUndefined();
    expect(decision.suggestedReason).toContain('不压队友');
    expect(decision.impact).toBe('按最少手数算：出牌前你还要 3 手出完。你：出完这手还剩 2 手；照建议：过，手里不动，还是 3 手。');

    const pairs = table({ current: 'self', hands: { self: hand('7:diamonds', '7:clubs', '9:hearts', '9:spades', '4:clubs', '4:spades'), enemy2: many('e2', 20) }, last: { player: 'enemy2', cards: hand('6:spades') } });
    const split = replay(pairs, [['self', [pairs.players.self.cards[0].id!]]]).decisions[0];
    expect(split.impact).toBe('按最少手数算：出牌前你还要 3 手出完。你：出完这手还剩 3 手（拆开了组好的牌，多出 1 手）；照建议：过，手里不动，还是 3 手。');

    const flush = table({ current: 'self', hands: { self: hand('6:spades', '7:spades', '8:spades', '9:spades', '10:spades', '6:clubs'), enemy2: many('e2', 20) }, last: { player: 'enemy2', cards: hand('5:hearts') } });
    const broke = replay(flush, [['self', [flush.players.self.cards[0].id!]]]).decisions[0];
    expect(broke.agrees).toBe(false);
    expect(broke.impact).toBe('按最少手数算：出牌前你还要 2 手出完。你：出完这手还剩 1 手（拆掉了 1 个炸弹）；照建议：出完这手还剩 1 手。');

    const out = table({ current: 'enemy1', hands: { enemy1: hand('5:clubs') } });
    const jiefeng = replay(out, [['enemy1', [out.players.enemy1.cards[0].id!]], ['teammate', 'pass'], ['enemy2', 'pass'], ['self', 'pass'],
      ['enemy2', [out.players.enemy2.cards[0].id!]]]);
    expect(jiefeng.moments.map((item) => item.text)).toEqual(['下家出完，拿到头游。', '下家出完那一手没人压，上家接风领出。']);

    const both = table({ current: 'enemy1', hands: { enemy1: hand('5:clubs'), enemy2: hand('9:spades') } });
    const order = replay(both, [['enemy1', [both.players.enemy1.cards[0].id!]], ['teammate', 'pass'], ['enemy2', 'pass'], ['self', 'pass'],
      ['enemy2', [both.players.enemy2.cards[0].id!]]]);
    expect(order.moments.map((item) => item.text).slice(1)).toEqual(['下家出完那一手没人压，上家接风领出。', '上家出完，拿到二游。']);
  });

  it('提示理由与局面不矛盾（50 副里每一步）', async () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      let state = createTableGame(seed).state;
      while (state.table.phase === 'playing') {
        const position = state.table.currentPlayer;
        const decision = decideAction(state, position);
        const where = `种子 ${seed} 第 ${state.history.length + 1} 步：${decision.reason}`;
        expect(decision.reason, where).not.toMatch(/(^|\D)0 张|单张 单张|只剩 \d 张，不急|一手；/);
        state = applyGameAction(state, position, decision.action).state;
      }
      await yieldToEventLoop();
    }
  }, 120_000);

  it('复盘能标出“压了队友”', async () => {
    // 电脑打到“你”跟队友的牌、且有牌能压时，故意压上去。
    let found = false;
    for (let seed = 1; seed <= 30 && !found; seed += 1) {
      await yieldToEventLoop();
      const game = createTableGame(seed);
      let state = game.state;
      for (let step = 0; step < 200 && state.table.phase === 'playing'; step += 1) {
        const position = state.table.currentPlayer;
        const last = state.table.lastHand;
        if (position === 'self' && last?.player === 'teammate' && last.pattern) {
          const beat = generatePlays(state.players.self.cards, game.level, last.pattern)
            .find((play) => play.cards.length < state.players.self.cards.length);
          if (beat) {
            state = applyGameAction(state, 'self', { type: 'play', cardIds: beat.cards.map((card) => card.id!), patternType: beat.pattern.type, wildAssignments: beat.pattern.wildAssignments }).state;
            const review = reviewDeal({ ...game, state });
            expect(review.notes.some((item) => item.text.includes('压了队友'))).toBe(true);
            found = true;
            break;
          }
        }
        state = applyGameAction(state, position, decideAction(state, position).action).state;
      }
    }
    expect(found).toBe(true);
  }, 120_000);
});
