import type { ProblemType } from '@/types/guandan';

export const QUESTION_BANK_STATUS: Record<ProblemType, { enabled: boolean; label: string; reason: string }> = {
  arrange: {
    enabled: false,
    label: '校验中',
    reason: '现有 12 道理牌题没有结构化参考分组，且最少手数尚无求解证明。',
  },
  memory: {
    enabled: true,
    label: '可练习',
    reason: '',
  },
  decision: {
    enabled: false,
    label: '重做中',
    reason: '现有策略题的牌局状态和唯一正确答案尚未通过规则核验。',
  },
};
