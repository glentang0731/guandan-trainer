import { describe, expect, it } from 'vitest';
import { getSaying, SAYING_GROUP_NAMES, SAYINGS, SAYINGS_INTRO } from './sayings';
import type { SayingGroup } from './sayings';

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
