import { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Crown, Bomb, Heart, Eye } from 'lucide-react';

export function CheatsheetPage() {
  const [openSection, setOpenSection] = useState<string | null>('ranks');

  const toggle = (id: string) => setOpenSection(prev => prev === id ? null : id);

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold text-white">理论速查</h2>
      <p className="text-sm text-gray-400">随时查阅规则、口诀和牌型大小</p>

      <Section
        title="牌型大小"
        icon={<Crown className="w-5 h-5 text-yellow-400" />}
        isOpen={openSection === 'ranks'}
        onToggle={() => toggle('ranks')}
      >
        <div className="space-y-2 text-sm">
          <div className="flex justify-between py-1 border-b border-white/10">
            <span className="text-white">四大天王</span>
            <span className="text-yellow-400 font-bold">最大</span>
          </div>
          <div className="flex justify-between py-1 border-b border-white/10">
            <span className="text-white">8头炸 / 7头炸 / 6头炸 / 5头炸</span>
            <span className="text-gray-400">依次递减</span>
          </div>
          <div className="flex justify-between py-1 border-b border-white/10">
            <span className="text-white">同花顺</span>
            <span className="text-gray-400">大于普通炸弹</span>
          </div>
          <div className="flex justify-between py-1 border-b border-white/10">
            <span className="text-white">4头炸</span>
            <span className="text-gray-400">最小炸弹</span>
          </div>
          <div className="flex justify-between py-1 border-b border-white/10">
            <span className="text-white">级牌（当前打的数字）</span>
            <span className="text-gray-400">除王外最大单张</span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-white">普通牌</span>
            <span className="text-gray-400">A &gt; K &gt; Q &gt; J &gt; 10 &gt; ... &gt; 2</span>
          </div>
        </div>
      </Section>

      <Section
        title="常见牌型"
        icon={<BookOpen className="w-5 h-5 text-blue-400" />}
        isOpen={openSection === 'patterns'}
        onToggle={() => toggle('patterns')}
      >
        <div className="grid grid-cols-2 gap-2 text-sm">
          {[
            { name: '单张', desc: '任意1张' },
            { name: '对子', desc: '相同2张' },
            { name: '三张', desc: '相同3张' },
            { name: '三带二', desc: '三张+对子' },
            { name: '顺子', desc: '连续5张' },
            { name: '连对', desc: '连续3对+' },
            { name: '钢板', desc: '连续2个三张' },
            { name: '炸弹', desc: '相同4张+' },
          ].map(p => (
            <div key={p.name} className="bg-[#0f2818] rounded-lg p-2.5">
              <div className="text-white font-medium">{p.name}</div>
              <div className="text-xs text-gray-400">{p.desc}</div>
            </div>
          ))}
        </div>
      </Section>

      <Section
        title="喂牌口诀"
        icon={<Heart className="w-5 h-5 text-red-400" />}
        isOpen={openSection === 'feeding'}
        onToggle={() => toggle('feeding')}
      >
        <div className="space-y-3 text-sm">
          <div className="bg-[#0f2818] rounded-lg p-3">
            <div className="text-yellow-400 font-bold mb-1">队友剩1张</div>
            <div className="text-gray-300">→ 喂单张，越小越好</div>
          </div>
          <div className="bg-[#0f2818] rounded-lg p-3">
            <div className="text-yellow-400 font-bold mb-1">队友剩2张</div>
            <div className="text-gray-300">→ 喂对子，越小越好</div>
          </div>
          <div className="bg-[#0f2818] rounded-lg p-3">
            <div className="text-yellow-400 font-bold mb-1">队友剩3张</div>
            <div className="text-gray-300">→ 不喂，等他自己出三带二</div>
          </div>
          <div className="bg-[#0f2818] rounded-lg p-3">
            <div className="text-yellow-400 font-bold mb-1">队友剩4张</div>
            <div className="text-gray-300">→ 大概率两对，喂对子</div>
          </div>
          <div className="bg-[#0f2818] rounded-lg p-3">
            <div className="text-yellow-400 font-bold mb-1">队友剩5张</div>
            <div className="text-gray-300">→ 喂三带二</div>
          </div>
        </div>
      </Section>

      <Section
        title="炸弹铁律"
        icon={<Bomb className="w-5 h-5 text-orange-400" />}
        isOpen={openSection === 'bomb'}
        onToggle={() => toggle('bomb')}
      >
        <ul className="text-sm text-gray-300 space-y-2 list-disc list-inside">
          <li>队友领出时，不炸（除非他要被闷死了）</li>
          <li>敌人要跑掉时，必炸（剩1-2张别犹豫）</li>
          <li>自己牌好时留炸争头游；牌差时早炸帮队友</li>
          <li>小炸换牌权，大炸保残局</li>
          <li>逢人配优先配炸弹，价值最大</li>
        </ul>
      </Section>

      <Section
        title="逢人配用法"
        icon={<Eye className="w-5 h-5 text-purple-400" />}
        isOpen={openSection === 'wild'}
        onToggle={() => toggle('wild')}
      >
        <div className="space-y-2 text-sm">
          <div className="flex items-center gap-2 text-green-400">
            <span className="text-lg">1</span>
            <span>配炸弹（4头→5头，或补小炸）—— 价值最大</span>
          </div>
          <div className="flex items-center gap-2 text-blue-400">
            <span className="text-lg">2</span>
            <span>配同花顺</span>
          </div>
          <div className="flex items-center gap-2 text-yellow-400">
            <span className="text-lg">3</span>
            <span>配顺子 / 连对 / 钢板</span>
          </div>
          <div className="flex items-center gap-2 text-red-400">
            <span className="text-lg">4</span>
            <span>只配成对子或单张 —— 最差用法，浪费</span>
          </div>
          <div className="mt-2 text-gray-400 text-xs">
            逢人配也可以当它自己（级牌）用。比如手里已有3张5，红桃5直接归队凑级牌炸弹。
          </div>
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
    <div className="bg-[#1a3d26] rounded-xl border border-[#2a6b40]/30 overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between p-4 text-left"
      >
        <div className="flex items-center gap-3">
          <div className="bg-white/10 p-2 rounded-lg">{icon}</div>
          <span className="font-bold text-white">{title}</span>
        </div>
        {isOpen ? <ChevronUp className="w-5 h-5 text-gray-400" /> : <ChevronDown className="w-5 h-5 text-gray-400" />}
      </button>
      {isOpen && <div className="px-4 pb-4">{children}</div>}
    </div>
  );
}
