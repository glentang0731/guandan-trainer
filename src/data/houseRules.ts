import { MATCH_RULES } from '@/domain/guandanMatch';
import { PLAY_FLOW_RULES } from '@/domain/guandanGame';
import { RULES_OVERVIEW } from '@/domain/guandanRules';

/**
 * “开打前和朋友对一下规则”清单。trainer 写训练器的做法（尽量直接引用规则引擎的说明）；
 * maybe 只写“可能不一样”的地方，不断言哪里一定怎么打；ask 是开打前可以问的一句话。
 */
export interface HouseRule {
  id: string;
  topic: string;
  trainer: string;
  maybe: string;
  ask: string;
}

export const HOUSE_RULES: HouseRule[] = [
  {
    id: 'upgrade-cap',
    topic: '升级能不能越过 A',
    trainer: MATCH_RULES[1],
    maybe: '有的牌友对“快到 A 时升好几级”另有算法。',
    ask: '升级升过了 A 怎么算？',
  },
  {
    id: 'fail-a',
    topic: '打 A 没过怎么办',
    trainer: '打 A 没过就继续打 A，直到过 A 为止，不退级。',
    maybe: '有的打法打 A 几次没过要退回 2 级（几次各地不一样）。',
    ask: '打 A 几次不过要退回去吗？',
  },
  {
    id: 'pass-a',
    topic: '怎样才算过 A',
    trainer: MATCH_RULES[2],
    maybe: '有的打法对搭档名次要求不同，或者在对手的级上赢了也算。',
    ask: '过 A 要搭档几游？在对方的级上赢算不算？',
  },
  {
    id: 'partner-tribute',
    topic: '头游和末游是搭档时进不进贡',
    trainer: '照样进贡：末游把贡牌交给自己的搭档，再从搭档手里收还贡。',
    maybe: '有的牌友觉得自己人之间不用进贡。',
    ask: '头游末游是一家的，还进贡吗？',
  },
  {
    id: 'double-tie',
    topic: '双贡两张一样大怎么分',
    trainer: MATCH_RULES[4],
    maybe: '有的打法让头游先挑，或者按别的顺序分。',
    ask: '双下进贡两张一样大，谁给谁？',
  },
  {
    id: 'anti',
    topic: '抗贡',
    trainer: MATCH_RULES[5],
    maybe: '双下时，有的打法要一个人手里就有两张大王才算抗贡。',
    ask: '双下时两人各一张大王，能抗贡吗？',
  },
  {
    id: 'return',
    topic: '还贡能还什么',
    trainer: MATCH_RULES[6],
    maybe: '有的打法不许用级牌还贡，或者对还贡的点数有别的限制。',
    ask: '还贡能还级牌吗？',
  },
  {
    id: 'joker-pair',
    topic: '三带二能不能带一对王',
    trainer: '不能：三带二里的“二”不能是大王对或小王对。',
    maybe: '有的牌友允许带王对。',
    ask: '三带二能带一对王吗？',
  },
  {
    id: 'wild',
    topic: '逢人配（红桃级牌）',
    trainer: `${RULES_OVERVIEW.wildRules[0]}${RULES_OVERVIEW.wildRules[2]}`,
    maybe: '一般都只认红桃级牌当配，但配能当什么牌，最好当面确认一次。',
    ask: '只有红桃级牌是配吧？配能当王吗？',
  },
  {
    id: 'bombs',
    topic: '炸弹谁大',
    trainer: `从小到大：${RULES_OVERVIEW.bombLadder.slice(1).map((step) => step.label).join(' < ')}。`,
    maybe: '同花顺排在哪一级，有的地方说法不同。',
    ask: '同花顺比几张的炸弹大？',
  },
  {
    id: 'jiefeng',
    topic: '接风',
    trainer: PLAY_FLOW_RULES[6],
    maybe: '有的打法由下一家接着出，而不是队友。',
    ask: '出完牌没人要，是队友接风吗？',
  },
  {
    id: 'report',
    topic: '报牌',
    trainer: '训练器一直显示每家还剩几张，不用报。',
    maybe: '线下一般看不到别人剩几张，剩得少了要报张数；剩几张开始报、要不要主动报，各桌不一样。',
    ask: '剩几张要报牌？要自己主动报吗？',
  },
  {
    id: 'first-lead',
    topic: '第一副谁先出',
    trainer: '训练器随机挑一家先出。之后每一副按进贡结果定：' + MATCH_RULES[7].replace('谁先出：', ''),
    maybe: '线下常见翻一张牌或别的办法决定第一副谁先出。',
    ask: '第一副谁先出？',
  },
];
