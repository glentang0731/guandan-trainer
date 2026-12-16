import { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Crown, Eye, Handshake, Heart, Layers3, MessageCircleQuestion, Quote } from 'lucide-react';
import { SayingCard } from '@/components/SayingCard';
import { PATTERN_GUIDE, RULESET_CONFIG, RULES_OVERVIEW } from '@/domain/guandanRules';
import { SAYING_GROUP_NAMES, SAYINGS, SAYINGS_INTRO } from '@/domain/sayings';
import type { SayingGroup } from '@/domain/sayings';
import { TEAMPLAY_INTRO, TEAMPLAY_TAKEAWAYS } from '@/domain/teamplay';
import { HOUSE_RULES } from '@/data/houseRules';

const teamplayGuide = [
  { title: '还贡怎么选', text: TEAMPLAY_TAKEAWAYS.return },
  { title: '拆不拆牌去压', text: TEAMPLAY_TAKEAWAYS.split },
  { title: '队友的牌不压', text: TEAMPLAY_TAKEAWAYS.teammateHold },
  { title: '队友报单怎么送', text: TEAMPLAY_TAKEAWAYS.teammateGift },
  { title: '队友报双怎么送', text: TEAMPLAY_TAKEAWAYS.teammateGiftPair },
  { title: '下家快出完怎么顶', text: TEAMPLAY_TAKEAWAYS.block },
  { title: '接风后先出什么', text: TEAMPLAY_TAKEAWAYS.jiefeng },
] as const;

const decisionPrompts = [
  { title: '先看局面', description: '确认谁领出、牌型、谁快出完，以及队友和对手的剩牌。' },
  { title: '再看牌权', description: '判断自己能否稳定接手；不要只因手里有大牌就一定顶牌。' },
  { title: '计算拆牌代价', description: '顶牌或喂牌可能拆散对子、顺子、钢板或炸弹，比较短期与后续影响。' },
  { title: '区分规则与策略', description: '出牌是否合法由规则判定；策略建议要注明依据和不确定性。' },
];

export function CheatsheetPage() {
  const [openSection, setOpenSection] = useState<string | null>('ranks');
  const toggle = (id: string) => setOpenSection((prev) => (prev === id ? null : id));

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">按竞技掼蛋规则（2022 版）· {RULES_OVERVIEW.deck}</p>

      <Section
        title="开打前和朋友对一下规则"
        icon={<MessageCircleQuestion className="h-5 w-5 text-sky-600" />}
        isOpen={openSection === 'house'}
        onToggle={() => toggle('house')}
      >
        <div className="space-y-2 text-sm">
          <p className="text-xs leading-relaxed text-muted-foreground">掼蛋各地、各桌的打法有差别。下面每条先写训练器怎么打，再写可能不一样的地方。开打前挑几条问一句，免得打到一半才发现规则不同。</p>
          {HOUSE_RULES.map((rule) => (
            <div key={rule.id} className="space-y-1 rounded-xl bg-secondary p-3">
              <div className="font-bold text-foreground">{rule.topic}</div>
              <p className="text-foreground/90"><span className="font-semibold text-ok">训练器里：</span>{rule.trainer}</p>
              <p className="text-foreground/90"><span className="font-semibold text-warning-foreground">可能不一样：</span>{rule.maybe}</p>
              <p className="text-sky-700">开打前问一句：“{rule.ask}”</p>
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="常用口诀（经验，不是规则）"
        icon={<Quote className="h-5 w-5 text-primary" />}
        isOpen={openSection === 'sayings'}
        onToggle={() => toggle('sayings')}
      >
        <div className="space-y-3">
          <p className="text-xs leading-relaxed text-muted-foreground">口诀各地说法不一样，朋友说的和这里不同很正常。{SAYINGS_INTRO}点每条下方的「为什么这样说？」可以展开原因。</p>
          {(Object.keys(SAYING_GROUP_NAMES) as SayingGroup[]).map((group) => (
            <div key={group} className="space-y-2">
              <h4 className="text-sm font-bold text-foreground">{SAYING_GROUP_NAMES[group]}</h4>
              {SAYINGS.filter((saying) => saying.group === group).map((saying) => (
                <SayingCard key={saying.id} saying={saying} showWhy="toggle" />
              ))}
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="配合与跟牌要点（经验，不是规则）"
        icon={<Handshake className="h-5 w-5 text-primary" />}
        isOpen={openSection === 'teamplay'}
        onToggle={() => toggle('teamplay')}
      >
        <div className="space-y-2 text-sm">
          <p className="text-xs leading-relaxed text-muted-foreground">{TEAMPLAY_INTRO}</p>
          {teamplayGuide.map((item) => (
            <div key={item.title} className="rounded-xl bg-secondary p-3">
              <div className="mb-1 font-bold text-primary">{item.title}</div>
              <div className="text-foreground/90">{item.text}</div>
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="牌力与炸弹层级"
        icon={<Crown className="h-5 w-5 text-warning" />}
        isOpen={openSection === 'ranks'}
        onToggle={() => toggle('ranks')}
      >
        <div className="space-y-3 text-sm">
          <p className="text-foreground/90">单张和同型普通组合：<span className="font-semibold text-primary">{RULES_OVERVIEW.rankOrder}</span></p>
          <p className="text-xs leading-relaxed text-muted-foreground">{RULES_OVERVIEW.sequenceRule}</p>
          <div className="space-y-1.5">
            {RULES_OVERVIEW.bombLadder.map((item, index) => (
              <div key={item.label} className="flex items-start gap-3 border-b border-border/70 py-1.5 last:border-0">
                <span className="w-5 shrink-0 font-semibold text-primary">{index + 1}.</span>
                <div className="flex-1">
                  <div className="font-medium text-foreground">{item.label}</div>
                  <div className="text-xs text-muted-foreground">{item.description}</div>
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">普通牌型须同型且张数相同才能比较；炸弹按上面的层级压制。</p>
        </div>
      </Section>

      <Section
        title="常见牌型"
        icon={<BookOpen className="h-5 w-5 text-sky-600" />}
        isOpen={openSection === 'patterns'}
        onToggle={() => toggle('patterns')}
      >
        <div className="grid grid-cols-1 gap-2 text-sm">
          {PATTERN_GUIDE.map((pattern) => (
            <div key={pattern.type} className="rounded-xl bg-secondary p-2.5">
              <div className="font-medium text-foreground">{pattern.name}</div>
              <div className="text-xs leading-relaxed text-muted-foreground">{pattern.description}</div>
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="逢人配用法"
        icon={<Eye className="h-5 w-5 text-primary" />}
        isOpen={openSection === 'wild'}
        onToggle={() => toggle('wild')}
      >
        <ul className="space-y-2 text-sm text-foreground/90">
          {RULES_OVERVIEW.wildRules.map((rule) => (
            <li key={rule} className="flex gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              <span>{rule}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        title="决策复盘提示（不是硬规则）"
        icon={<Heart className="h-5 w-5 text-destructive" />}
        isOpen={openSection === 'decisions'}
        onToggle={() => toggle('decisions')}
      >
        <div className="space-y-2 text-sm">
          {decisionPrompts.map((prompt) => (
            <div key={prompt.title} className="rounded-xl bg-secondary p-3">
              <div className="mb-1 font-bold text-primary">{prompt.title}</div>
              <div className="text-foreground/90">{prompt.description}</div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">是否跟牌、喂牌或炸牌依具体牌局而定；这些提示不代替对当前牌面的判断。</p>
        </div>
      </Section>

      <Section
        title="一副牌的基础信息"
        icon={<Layers3 className="h-5 w-5 text-ok" />}
        isOpen={openSection === 'deck'}
        onToggle={() => toggle('deck')}
      >
        <div className="space-y-2 text-sm text-foreground/90">
          <p>{RULES_OVERVIEW.deck}</p>
          <p>普通牌每种点数/花色有 {RULESET_CONFIG.cardsPerPhysicalFace} 张实体副本；大王、小王各 {RULESET_CONFIG.jokersPerColor} 张。</p>
          <p>红桃当前级牌共 {RULESET_CONFIG.deckCopies} 张，都是逢人配。</p>
        </div>
      </Section>
    </div>
  );
}

function Section({
  title,
  icon,
  isOpen,
  onToggle,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-soft">
      <button type="button" aria-expanded={isOpen} onClick={onToggle} className="flex min-h-14 w-full items-center justify-between p-4 text-left">
        <div className="flex items-center gap-3">
          <span className="rounded-lg bg-secondary p-2">{icon}</span>
          <span className="font-bold text-foreground">{title}</span>
        </div>
        {isOpen ? <ChevronUp aria-hidden="true" className="h-5 w-5 text-muted-foreground" /> : <ChevronDown aria-hidden="true" className="h-5 w-5 text-muted-foreground" />}
      </button>
      {isOpen && <div className="px-4 pb-4">{children}</div>}
    </section>
  );
}
