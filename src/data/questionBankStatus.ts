import type { ProblemType } from '@/types/guandan';

export const QUESTION_BANK_STATUS: Record<ProblemType, { enabled: boolean; label: string; reason: string }> = {
  arrange: {
    enabled: true,
    label: '可练习',
    reason: '',
  },
  memory: {
    enabled: true,
    label: '可练习',
    reason: '',
  },
  decision: {
    enabled: true,
    label: '可练习',
    reason: '旧的固定决策题已删除，改以“配合判断”（quiz 题型 teamplay）开放：局面由出题器按规则引擎生成，对的选项就是教练（tableAI）给的那一手，错的选项各有程序能核对的理由，测试逐题复算（Glen 2026-12-14 定）。',
  },
};

/** 教练牌桌开关：只有 `src/domain/selfPlay.checks` 的 2000 副自动对打全部通过才打开（Glen 2026-11-29 同意）。 */
export const TABLE_STATUS = {
  enabled: true,
  evidence: '四个电脑玩家自动对打 2000 副：零非法出牌、零卡死，实体牌和名次全部核对无误。',
};
