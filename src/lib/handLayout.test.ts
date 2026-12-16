import { describe, expect, it } from 'vitest';
import { addCustomGroup, buildHandColumns, reconcileCustomGroups, removeCustomGroup } from '@/lib/handLayout';
import type { Card } from '@/types/guandan';

const c = (id: string, rank: Card['rank'], suit: Card['suit']): Card => ({ id, rank, suit });

describe('handLayout', () => {
  const sampleHand: Card[] = [
    c('jk1', 'JK', null),
    c('jk2', 'jk', null),
    c('h5-1', '5', 'hearts'), // 打 5 时是逢人配
    c('s5-1', '5', 'spades'),
    c('d5-1', '5', 'diamonds'),
    c('hA-1', 'A', 'hearts'),
    c('s8-1', '8', 'spades'),
    c('h8-1', '8', 'hearts'),
    c('d8-1', '8', 'diamonds'),
    c('c8-1', '8', 'clubs'),
    c('h3-1', '3', 'hearts'),
  ];

  it('按牌力分列：配最左、王合成一列、普通级牌在 A 前、4 张 8 标炸×4', () => {
    const cols = buildHandColumns(sampleHand, '5', 'power');
    expect(cols.map((col) => col.key)).toEqual(['wild', 'jokers', 'rank-5', 'rank-A', 'rank-8', 'rank-3']);
    expect(cols[0].label).toBe('配');
    expect(cols[0].cards.map((card) => card.id)).toEqual(['h5-1']);
    expect(cols[1].label).toBe('王');
    expect(cols[1].cards.map((card) => card.id)).toEqual(['jk1', 'jk2']);
    expect(cols[1].bombLabel).toBeUndefined();
    expect(cols[2].label).toBe('5级');
    expect(cols[2].cards.map((card) => card.id)).toEqual(['s5-1', 'd5-1']);
    expect(cols[4].bombLabel).toBe('炸×4');
  });

  it('四张王时标记天王炸', () => {
    const fourJokers = [
      c('jk1', 'JK', null),
      c('jk2', 'JK', null),
      c('jk3', 'jk', null),
      c('jk4', 'jk', null),
    ];
    const cols = buildHandColumns(fourJokers, '2', 'power');
    expect(cols).toHaveLength(1);
    expect(cols[0].bombLabel).toBe('天王炸');
  });

  it('按自然点数分列：级牌回到自然点数位置，配仍在最左', () => {
    const cols = buildHandColumns(sampleHand, '5', 'natural');
    expect(cols.map((col) => col.key)).toEqual(['wild', 'jokers', 'rank-A', 'rank-8', 'rank-5', 'rank-3']);
    expect(cols[4].label).toBe('5级');
  });

  it('按花色分列：配最左、红黑方梅各一列（列内从小到大）、王在最右', () => {
    const cols = buildHandColumns(sampleHand, '5', 'suit');
    expect(cols.map((col) => col.key)).toEqual(['wild', 'suit-hearts', 'suit-spades', 'suit-diamonds', 'suit-clubs', 'jokers']);
    // 红桃列：3, 8, A（从小到大，方便找同花顺）
    expect(cols[1].cards.map((card) => card.rank)).toEqual(['3', '8', 'A']);
  });

  it('自定义分组：理成一摞后排在最左，显示牌型，且原列不再重复包含这些牌', () => {
    const groups = addCustomGroup([], ['s8-1', 'h8-1', 'd8-1', 'c8-1'], sampleHand);
    const cols = buildHandColumns(sampleHand, '5', 'power', groups);
    expect(cols[0].isCustom).toBe(true);
    expect(cols[0].label).toBe('4炸');
    expect(cols[0].bombLabel).toBe('4炸');
    expect(cols.find((col) => col.key === 'rank-8')).toBeUndefined();
    const totalCards = cols.reduce((sum, col) => sum + col.cards.length, 0);
    expect(totalCards).toBe(sampleHand.length);
  });

  it('出了自定义列里的一部分牌后，剩余牌自动解散回默认列', () => {
    const groups = addCustomGroup([], ['s8-1', 'h8-1', 'd8-1', 'c8-1'], sampleHand);
    const afterPlay = sampleHand.filter((card) => card.id !== 's8-1');
    expect(reconcileCustomGroups(groups, afterPlay)).toEqual([]);
    const cols = buildHandColumns(afterPlay, '5', 'power', groups);
    expect(cols.every((col) => !col.isCustom)).toBe(true);
    expect(cols.find((col) => col.key === 'rank-8')?.cards).toHaveLength(3);
  });

  it('从已有自定义列抽走部分牌组新摞时，旧摞解散，无重复牌', () => {
    let groups = addCustomGroup([], ['s8-1', 'h8-1', 'd8-1', 'c8-1'], sampleHand);
    groups = addCustomGroup(groups, ['s8-1', 'h8-1'], sampleHand);
    expect(groups).toEqual([['s8-1', 'h8-1']]);
    const cols = buildHandColumns(sampleHand, '5', 'power', groups);
    expect(cols[0].label).toBe('对子');
    expect(cols.find((col) => col.key === 'rank-8')?.cards.map((card) => card.id)).toEqual(['d8-1', 'c8-1']);
  });

  it('removeCustomGroup 拆散指定自定义列', () => {
    const groups = [['hA-1'], ['s8-1', 'h8-1']];
    expect(removeCustomGroup(groups, 0)).toEqual([['s8-1', 'h8-1']]);
  });

  it('27 张满手牌（含两张配和四张王）所有牌不丢不重', () => {
    const ranks: Card['rank'][] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
    const full27: Card[] = [
      c('w1', '2', 'hearts'),
      c('w2', '2', 'hearts'),
      c('j1', 'JK', null),
      c('j2', 'JK', null),
      c('j3', 'jk', null),
      c('j4', 'jk', null),
      ...ranks.map((r, i) => c(`s-${i}`, r, 'spades')),
      ...ranks.slice(0, 8).map((r, i) => c(`d-${i}`, r, 'diamonds')),
    ];
    expect(full27).toHaveLength(27);
    for (const mode of ['power', 'suit', 'natural'] as const) {
      const cols = buildHandColumns(full27, '2', mode);
      const ids = cols.flatMap((col) => col.cards.map((card) => card.id));
      expect(ids).toHaveLength(27);
      expect(new Set(ids).size).toBe(27);
    }
  });
});
