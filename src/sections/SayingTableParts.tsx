import { useState } from 'react';
import { describePattern } from '@/domain/quiz';
import { adviceText, getSaying, sceneLabel } from '@/domain/sayings';
import type { SayingScene } from '@/domain/sayings';
import type { SayingReview } from '@/domain/tableCoach';
import type { GameState } from '@/types/simulation';

/** 牌桌提醒最多直接显示几条，多的折叠。 */
const MAX_TIPS = 3;
/** 复盘里默认列出几条没照口诀的。 */
const MAX_MISSED = 6;

/** 轮到你时，“你的手牌”上方的口诀提醒：一条一行，点开看意思和别照搬。 */
export function SayingTips({ state, scenes }: { state: GameState; scenes: SayingScene[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? scenes : scenes.slice(0, MAX_TIPS);
  return (
    <div className="space-y-1">
      {shown.map((scene, index) => {
        const saying = getSaying(scene.id);
        const expanded = open === index;
        return (
          <div key={`${scene.id}-${scene.seats.join()}-${index}`} className="rounded-lg border border-sky-400/30 bg-sky-950/40">
            <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : index)}
              className="flex min-h-11 w-full items-center px-2.5 text-left text-xs text-sky-100">
              <span>口诀 · {sceneLabel(state, scene)}：<b className="text-white">{saying.name}</b></span>
            </button>
            {expanded && (
              <div className="space-y-1 px-2.5 pb-2 text-xs text-gray-200">
                <p>按口诀：{adviceText(scene.advice)}。</p>
                <p>意思：{saying.meaning}</p>
                <p>别照搬：{saying.except}</p>
                <p className="text-gray-400">口诀是经验，不是规则。</p>
              </div>
            )}
          </div>
        );
      })}
      {scenes.length > MAX_TIPS && (
        <button type="button" onClick={() => setShowAll((value) => !value)} className="min-h-11 w-full rounded-lg bg-white/5 text-xs text-sky-100">
          {showAll ? '收起' : `还有 ${scenes.length - MAX_TIPS} 条`}
        </button>
      )}
    </div>
  );
}

function reviewLine(item: SayingReview): string {
  const actual = item.actual ? `出了 ${describePattern(item.actual.pattern)}` : '过了';
  return `第 ${item.index + 1} 步：${item.situation}。口诀“${getSaying(item.id).name}”说：${item.advice}。你${actual}。`;
}

/** 复盘“口诀对照”：口诀是经验，不算对错。 */
export function SayingReviewBlock({ items }: { items: SayingReview[] }) {
  const [showFollowed, setShowFollowed] = useState(false);
  const [showAllMissed, setShowAllMissed] = useState(false);
  const missed = items.filter((item) => !item.followed);
  const followed = items.filter((item) => item.followed);
  const shownMissed = showAllMissed ? missed : missed.slice(0, MAX_MISSED);
  return (
    <div className="space-y-2 rounded-xl bg-[#1a3d26] p-3">
      <h3 className="text-sm font-bold text-gray-200">口诀对照（口诀是经验，不算对错）</h3>
      <p className="text-sm text-gray-200">
        {items.length === 0 ? '这一副没遇到口诀场景。' : `这一副你遇到 ${items.length} 次口诀场景，${followed.length} 次照口诀出了。`}
      </p>
      {shownMissed.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-sm text-gray-200">
          {shownMissed.map((item) => <li key={`${item.index}-${item.id}-${item.situation}`}>{reviewLine(item)}</li>)}
        </ul>
      )}
      {missed.length > MAX_MISSED && (
        <button type="button" onClick={() => setShowAllMissed((value) => !value)} className="min-h-11 w-full rounded-lg bg-white/5 text-sm text-gray-200">
          {showAllMissed ? '收起' : `还有 ${missed.length - MAX_MISSED} 次没照口诀出`}
        </button>
      )}
      {followed.length > 0 && (
        <button type="button" onClick={() => setShowFollowed((value) => !value)} className="min-h-11 w-full rounded-lg bg-white/5 text-sm text-gray-200">
          {showFollowed ? '收起照口诀出的' : `再看看照口诀出的 ${followed.length} 次`}
        </button>
      )}
      {showFollowed && (
        <ul className="list-disc space-y-1 pl-5 text-sm text-gray-300">
          {followed.map((item) => <li key={`${item.index}-${item.id}-${item.situation}`}>{reviewLine(item)}</li>)}
        </ul>
      )}
    </div>
  );
}
