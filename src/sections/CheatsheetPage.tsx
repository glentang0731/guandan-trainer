import { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Crown, Heart, Eye, Layers3, MessageCircleQuestion } from 'lucide-react';
import { PATTERN_GUIDE, RULESET_CONFIG, RULES_OVERVIEW } from '@/domain/guandanRules';
import { HOUSE_RULES } from '@/data/houseRules';

const decisionPrompts = [
  { title: '先看局面', description: '确认谁领出、牌型、谁快出完，以及队友和对手的剩牌。' },
  { title: '再看牌权', description: '判断自己能否稳定接手；不要只因手里有大牌就一定顶牌。' },
  { title: '计算拆牌代价', description: '顶牌或喂牌可能拆散对子、顺子、钢板或炸弹，比较短期与后续影响。' },
  { title: '区分规则与策略', description: '出牌是否合法由规则判定；策略建议要注明依据和不确定性。' },
];

export function CheatsheetPage() {
  const [openSection, setOpenSection] = useState<string | null>('ranks');
  const toggle = (id: string) => setOpenSection((prev) => prev === id ? null : id);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-white">规则速查</h2>
        <p className="mt-1 text-sm text-gray-400">按竞技掼蛋规则（2022 版）· {RULES_OVERVIEW.deck}</p>
      </div>

      <Section
        title="开打前和朋友对一下规则"
        icon={<MessageCircleQuestion className="w-5 h-5 text-sky-300" />}
        isOpen={openSection === 'house'}
        onToggle={() => toggle('house')}
      >
        <div className="space-y-2 text-sm">
          <p className="text-xs leading-relaxed text-gray-400">掼蛋各地、各桌的打法有差别。下面每条先写训练器怎么打，再写可能不一样的地方。开打前挑几条问一句，免得打到一半才发现规则不同。</p>
          {HOUSE_RULES.map((rule) => (
            <div key={rule.id} className="space-y-1 rounded-lg bg-[#0f2818] p-3">
              <div className="font-bold text-white">{rule.topic}</div>
              <p className="text-gray-300"><span className="text-green-300">训练器里：</span>{rule.trainer}</p>
              <p className="text-gray-300"><span className="text-yellow-300">可能不一样：</span>{rule.maybe}</p>
              <p className="text-sky-200">开打前问一句：“{rule.ask}”</p>
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="牌力与炸弹层级"
        icon={<Crown className="w-5 h-5 text-yellow-400" />}
        isOpen={openSection === 'ranks'}
        onToggle={() => toggle('ranks')}
      >
        <div className="space-y-3 text-sm">
          <p className="text-gray-300">单张和同型普通组合：<span className="text-yellow-300">{RULES_OVERVIEW.rankOrder}</span></p>
          <p className="text-xs leading-relaxed text-gray-400">{RULES_OVERVIEW.sequenceRule}</p>
          <div className="space-y-1.5">
            {RULES_OVERVIEW.bombLadder.map((item, index) => (
              <div key={item.label} className="flex items-start gap-3 border-b border-white/10 py-1.5 last:border-0">
                <span className="w-5 shrink-0 text-yellow-400">{index + 1}.</span>
                <div className="flex-1">
                  <div className="text-white">{item.label}</div>
                  <div className="text-xs text-gray-400">{item.description}</div>
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-gray-500">普通牌型须同型且张数相同才能比较；炸弹按上面的层级压制。</p>
        </div>
      </Section>

      <Section
        title="常见牌型"
        icon={<BookOpen className="w-5 h-5 text-blue-400" />}
        isOpen={openSection === 'patterns'}
        onToggle={() => toggle('patterns')}
      >
        <div className="grid grid-cols-1 gap-2 text-sm">
          {PATTERN_GUIDE.map((pattern) => (
            <div key={pattern.type} className="rounded-lg bg-[#0f2818] p-2.5">
              <div className="font-medium text-white">{pattern.name}</div>
              <div className="text-xs leading-relaxed text-gray-400">{pattern.description}</div>
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="逢人配用法"
        icon={<Eye className="w-5 h-5 text-purple-400" />}
        isOpen={openSection === 'wild'}
        onToggle={() => toggle('wild')}
      >
        <ul className="space-y-2 text-sm text-gray-300">
          {RULES_OVERVIEW.wildRules.map((rule) => <li key={rule} className="flex gap-2"><span className="text-purple-300">•</span><span>{rule}</span></li>)}
        </ul>
      </Section>

      <Section
        title="决策复盘提示（不是硬规则）"
        icon={<Heart className="w-5 h-5 text-red-400" />}
        isOpen={openSection === 'decisions'}
        onToggle={() => toggle('decisions')}
      >
        <div className="space-y-2 text-sm">
          {decisionPrompts.map((prompt) => (
            <div key={prompt.title} className="rounded-lg bg-[#0f2818] p-3">
              <div className="mb-1 font-bold text-yellow-300">{prompt.title}</div>
              <div className="text-gray-300">{prompt.description}</div>
            </div>
          ))}
          <p className="text-xs text-gray-500">是否跟牌、喂牌或炸牌依具体牌局而定；这些提示不代替对当前牌面的判断。</p>
        </div>
      </Section>

      <Section
        title="一副牌的基础信息"
        icon={<Layers3 className="w-5 h-5 text-green-400" />}
        isOpen={openSection === 'deck'}
        onToggle={() => toggle('deck')}
      >
        <div className="space-y-2 text-sm text-gray-300">
          <p>{RULES_OVERVIEW.deck}</p>
          <p>普通牌每种点数/花色有 {RULESET_CONFIG.cardsPerPhysicalFace} 张实体副本；大王、小王各 {RULESET_CONFIG.jokersPerColor} 张。</p>
          <p>红桃当前级牌共 {RULESET_CONFIG.deckCopies} 张，都是逢人配。</p>
        </div>
      </Section>
    </div>
  );
}

function Section({ title, icon, isOpen, onToggle, children }: {
  title: string;
  icon: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-[#2a6b40]/30 bg-[#1a3d26]">
      <button type="button" aria-expanded={isOpen} onClick={onToggle} className="flex min-h-14 w-full items-center justify-between p-4 text-left">
        <div className="flex items-center gap-3">
          <span className="rounded-lg bg-white/10 p-2">{icon}</span>
          <span className="font-bold text-white">{title}</span>
        </div>
        {isOpen ? <ChevronUp aria-hidden="true" className="h-5 w-5 text-gray-400" /> : <ChevronDown aria-hidden="true" className="h-5 w-5 text-gray-400" />}
      </button>
      {isOpen && <div className="px-4 pb-4">{children}</div>}
    </section>
  );
}
