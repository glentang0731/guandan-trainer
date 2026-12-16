import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GroupedHandView } from '@/components/GroupedHandView';
import type { Card } from '@/types/guandan';

const c = (id: string, rank: Card['rank'], suit: Card['suit']): Card => ({ id, rank, suit });

describe('GroupedHandView', () => {
  const hand: Card[] = [
    c('w1', '5', 'hearts'),
    c('jk1', 'JK', null),
    c('jk2', 'JK', null),
    c('jk3', 'jk', null),
    c('jk4', 'jk', null),
    c('s8-1', '8', 'spades'),
    c('h8-1', '8', 'hearts'),
    c('d8-1', '8', 'diamonds'),
    c('c8-1', '8', 'clubs'),
  ];

  it('渲染配列、天王炸列、炸弹列和中文读屏标签', () => {
    const html = renderToStaticMarkup(
      <GroupedHandView
        cards={hand}
        level="5"
        sortMode="power"
        onSortChange={() => undefined}
        onToggleCard={() => undefined}
        onToggleColumn={() => undefined}
        canGroup
      />,
    );
    expect(html).toContain('data-badge="wild"');
    expect(html).toContain('逢人配列，共 1 张');
    expect(html).toContain('天王炸');
    expect(html).toContain('炸×4');
    expect(html).toContain('按牌力');
    expect(html).toContain('按花色');
    expect(html).toContain('按点数');
    expect(html).toContain('理成一摞');
  });

  it('有自定义分组时显示自定义列标签、拆散和恢复默认按钮', () => {
    const html = renderToStaticMarkup(
      <GroupedHandView
        cards={hand}
        level="5"
        sortMode="power"
        customGroups={[['s8-1', 'h8-1', 'd8-1', 'c8-1']]}
        selectedIds={['s8-1']}
        onToggleCard={() => undefined}
        onToggleColumn={() => undefined}
        canGroup
      />,
    );
    expect(html).toContain('自定义分组 4炸，共 4 张');
    expect(html).toContain('拆散');
    expect(html).toContain('恢复默认');
  });

  it('所有按钮都带 type="button" 且空手牌显示提示文案', () => {
    const html = renderToStaticMarkup(
      <GroupedHandView cards={[]} level="2" sortMode="power" emptyText="已经全部分完了" />,
    );
    expect(html).toContain('已经全部分完了');
    expect(html).not.toMatch(/<button(?![^>]*type="button")/);
  });
});
