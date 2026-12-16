import { describe, expect, it } from 'vitest';
import { INITIAL_NAV, parseNavState } from './navigation';

describe('navigation history state parsing', () => {
  it('解析合法的顶层与多层子页状态', () => {
    expect(parseNavState({ guandanNav: INITIAL_NAV })).toEqual({ tab: 'home', stack: [] });
    const nested = {
      guandanNav: {
        tab: 'training',
        stack: [{ type: 'lessons' }, { type: 'lesson', lessonId: 'wild' }],
      },
    };
    expect(parseNavState(nested)).toEqual(nested.guandanNav);
  });

  it('非法或非本应用状态返回 null', () => {
    expect(parseNavState(null)).toBeNull();
    expect(parseNavState({})).toBeNull();
    expect(parseNavState({ guandanNav: { tab: 'unknown', stack: [] } })).toBeNull();
    expect(parseNavState({ guandanNav: { tab: 'home', stack: [{ type: 'bogus' }] } })).toBeNull();
  });
});
