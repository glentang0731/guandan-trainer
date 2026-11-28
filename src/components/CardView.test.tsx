import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ArrangeRoundContext } from '@/components/ArrangeRoundContext';
import { CardTable } from '@/components/CardTable';
import { CardView } from '@/components/CardView';
import { countWildCards, getLevelBadge } from '@/lib/cardLevel';
import { arrangeProblems } from '@/lib/pokerData';
import type { Card } from '@/types/guandan';

const heart4: Card = { id: 'h4-a', rank: '4', suit: 'hearts' };
const spade4: Card = { id: 's4-a', rank: '4', suit: 'spades' };
const heart5: Card = { id: 'h5-a', rank: '5', suit: 'hearts' };
const joker: Card = { id: 'jk-a', rank: 'JK', suit: null };

describe('getLevelBadge', () => {
  it('打 4 时红桃 4 是逢人配', () => expect(getLevelBadge(heart4, '4')).toBe('wild'));
  it('打 4 时非红桃 4 只是级牌', () => expect(getLevelBadge(spade4, '4')).toBe('level'));
  it('红桃 5 在打 4 时是普通牌', () => expect(getLevelBadge(heart5, '4')).toBeNull());
  it('王永远不是级牌或逢人配', () => expect(getLevelBadge(joker, '4')).toBeNull());
  it('传入级牌后不信任题目数据里的 isWild', () => {
    expect(getLevelBadge({ ...heart5, isWild: true }, '4')).toBeNull();
    expect(getLevelBadge({ ...heart4, isWild: false }, '4')).toBe('wild');
  });
  it('未传级牌时才回退到 isWild（旧页面兼容）', () => {
    expect(getLevelBadge({ ...heart5, isWild: true })).toBe('wild');
    expect(getLevelBadge(heart4)).toBeNull();
  });
});

describe('CardView 徽标渲染', () => {
  it('逢人配显示金色“配”，读屏名称含逢人配', () => {
    const html = renderToStaticMarkup(<CardView card={heart4} level="4" />);
    expect(html).toContain('data-badge="wild"');
    expect(html).toContain('逢人配');
  });
  it('分组后（disabled）徽标仍保留', () => {
    const html = renderToStaticMarkup(<CardView card={heart4} level="4" onClick={() => undefined} disabled handLabel="2" />);
    expect(html).toContain('data-badge="wild"');
  });
  it('普通级牌显示蓝色“级”', () => {
    const html = renderToStaticMarkup(<CardView card={spade4} level="4" />);
    expect(html).toContain('data-badge="level"');
    expect(html).toContain('级牌');
  });
});

describe('CardView 大小王', () => {
  it('大王为红色，小王为黑色，牌面写中文', () => {
    const big = renderToStaticMarkup(<CardView card={joker} />);
    const small = renderToStaticMarkup(<CardView card={{ id: 'jk-b', rank: 'jk', suit: null }} />);
    expect(big).toContain('大王');
    expect(big).toContain('#c41e3a');
    expect(small).toContain('小王');
    expect(small).toContain('#1a1a1a');
    expect(small).not.toContain('#c41e3a');
  });
});

describe('ArrangeRoundContext', () => {
  it('说明打几与逢人配，并区分红桃配与其它级牌', () => {
    const html = renderToStaticMarkup(<ArrangeRoundContext level="4" cards={[heart4, spade4, heart5]} />);
    expect(html).toContain('本题打 4');
    expect(html).toContain('逢人配');
    expect(html).toContain('1 张逢人配');
    expect(html).toContain('不计入 27 张手牌');
  });
  it('手牌没有逢人配时明确说明', () => {
    const html = renderToStaticMarkup(<ArrangeRoundContext level="4" cards={[spade4, heart5]} />);
    expect(html).toContain('本题手牌没有逢人配');
  });
  it('所有 V2 理牌题都能给出一致的打几说明', () => {
    for (const problem of arrangeProblems) {
      const html = renderToStaticMarkup(<ArrangeRoundContext level={problem.level} cards={problem.cards} />);
      expect(html).toContain(`本题打 ${problem.level}`);
      const wilds = countWildCards(problem.cards, problem.level);
      expect(html.includes('本题手牌没有逢人配')).toBe(wilds === 0);
    }
  });
});

describe('CardTable', () => {
  it('透传级牌：表中红桃级牌带配徽标，仅有 subtitle 时也显示提示', () => {
    const html = renderToStaticMarkup(<CardTable cards={[heart4, spade4, heart5]} level="4" subtitle="点选手牌" />);
    expect(html).toContain('data-badge="wild"');
    expect(html).toContain('data-badge="level"');
    expect(html).toContain('点选手牌');
  });
});
