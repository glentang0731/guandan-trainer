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
    enabled: false,
    label: '开发中',
    reason: '现有策略题的牌局状态和唯一正确答案尚未通过规则核验。',
  },
};

/** 教练牌桌开关：只有 `src/domain/selfPlay.checks` 的 2000 副自动对打全部通过才打开（Glen 2026-11-29 同意）。 */
export const TABLE_STATUS = {
  enabled: true,
  evidence: '四个电脑玩家自动对打 2000 副：零非法出牌、零卡死，实体牌和名次全部核对无误。',
};
