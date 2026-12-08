import { useRef, useState } from 'react';
import { Trophy, TrendingUp, Calendar, Target, Download, Upload, Trash2 } from 'lucide-react';
import { TIER_NAMES } from '@/domain/quiz';
import { clearTrainingData, getAccuracy, getLocalDateKey, loadStats, loadTraining } from '@/lib/storage';
import { abilityAccuracy, ABILITY_NAMES, tierFor } from '@/lib/dailyTraining';
import { averageTime, compareWeeks, percent, trendDays } from '@/lib/progressTrend';
import type { TrendDay } from '@/lib/progressTrend';
import { exportBackup, importBackup, parseBackup } from '@/lib/backup';
import type { BackupSummary } from '@/lib/backup';
import type { StoredData } from '@/lib/storage';
import type { AbilityKey, TrainingData } from '@/types/training';

type Notice = { tone: 'ok' | 'error'; text: string } | null;
type DataChanged = (notice: Notice) => void;

export function ProgressPage() {
  const [reload, setReload] = useState<{ version: number; notice: Notice }>({ version: 0, notice: null });
  const onDataChanged: DataChanged = (notice) => setReload((value) => ({ version: value.version + 1, notice }));
  return <ProgressContent key={reload.version} notice={reload.notice} onDataChanged={onDataChanged} />;
}

function ProgressContent({ notice, onDataChanged }: { notice: Notice; onDataChanged: DataChanged }) {
  const [stats] = useState(() => loadStats());
  const [training] = useState(() => loadTraining());
  const today = getLocalDateKey(new Date());
  const practised = (Object.keys(ABILITY_NAMES) as AbilityKey[]).filter((key) => (training.abilities[key]?.attempts ?? 0) > 0);

  if (stats.totalAttempts === 0 && practised.length === 0) {
    return (
      <div className="space-y-5">
        <div className="flex flex-col items-center justify-center py-12 text-gray-400">
          <Trophy className="w-12 h-12 mb-4 opacity-30" />
          <p className="text-sm">还没有训练记录</p>
          <p className="text-xs mt-2">去首页开始今天的训练；换了手机可以在下面导入备份</p>
        </div>
        <BackupCard initialNotice={notice} onDataChanged={onDataChanged} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold text-white">训练进度</h2>

      <div className="grid grid-cols-2 gap-3">
        <StatCard icon={<Target className="w-5 h-5 text-yellow-400" />} label="总题数" value={stats.totalAttempts} />
        <StatCard icon={<TrendingUp className="w-5 h-5 text-green-400" />} label="正确率" value={`${getAccuracy(stats)}%`} />
        <StatCard icon={<Calendar className="w-5 h-5 text-blue-400" />} label="连续天数" value={stats.streakDays} />
        <StatCard icon={<Trophy className="w-5 h-5 text-purple-400" />} label="正确题数" value={stats.correctAttempts} />
      </div>

      <OverallChart training={training} today={today} />

      {practised.length > 0 && (
        <div className="bg-[#1a3d26] rounded-2xl p-4 border border-[#2a6b40]/50">
          <h3 className="text-sm font-bold text-gray-300">各项能力的变化</h3>
          <p className="text-xs text-gray-500 mt-1 mb-3">柱子是每天的正确率，没练的日子是一个点。</p>
          <div className="space-y-5">
            {practised.map((key) => <AbilityTrend key={key} ability={key} training={training} today={today} />)}
          </div>
        </div>
      )}

      <BackupCard initialNotice={notice} onDataChanged={onDataChanged} />
    </div>
  );
}

function dayLabel(date: string, today: string): string {
  return date === today ? '今' : String(Number(date.slice(8)));
}

function OverallChart({ training, today }: { training: TrainingData; today: string }) {
  const days = trendDays(training.daily, today);
  const maxDay = Math.max(...days.map((day) => day.answered), 1);
  const firstRecorded = Object.keys(training.daily).sort()[0];
  const startsInside = !firstRecorded || firstRecorded > days[0].date;
  return (
    <div className="bg-[#1a3d26] rounded-2xl p-4 border border-[#2a6b40]/50">
      <h3 className="text-sm font-bold text-gray-300">最近 14 天练了多少</h3>
      <p className="text-xs text-gray-500 mt-1 mb-3">
        柱子高低是题数，黄色部分是答对的。
        {startsInside && (firstRecorded ? `从 ${formatDate(firstRecorded)}开始记，之前的练习不在图里。` : '从今天开始按天记录。')}
      </p>
      <div className="flex items-end justify-between h-28 gap-1">
        {days.map((day) => (
          <div key={day.date} className="flex-1 flex flex-col items-center justify-end gap-1 h-full" aria-label={`${day.date}：${day.answered} 题，答对 ${day.correct}`}>
            <div className="text-[9px] text-gray-500">{day.answered > 0 ? day.answered : ''}</div>
            <div className="w-full bg-[#0f2818] rounded-t relative" style={{ height: `${day.answered > 0 ? Math.max((day.answered / maxDay) * 100, 6) : 2}%` }}>
              {day.answered > 0 && <div className="absolute bottom-0 left-0 right-0 bg-yellow-500/70 rounded-t" style={{ height: `${(day.correct / day.answered) * 100}%` }} />}
            </div>
            <div className={`text-[10px] ${day.date === today ? 'text-yellow-400 font-bold' : 'text-gray-500'}`}>{dayLabel(day.date, today)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AbilityTrend({ ability, training, today }: { ability: AbilityKey; training: TrainingData; today: string }) {
  const stats = training.abilities[ability]!;
  const days = trendDays(training.daily, today, ability);
  const week = compareWeeks(days);
  const accuracy = abilityAccuracy(stats);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-bold text-white">{ABILITY_NAMES[ability]}</span>
        <span className="text-xs text-gray-400">
          近 {stats.recent.length} 题 {accuracy === null ? '—' : `${Math.round(accuracy * 100)}%`} · {TIER_NAMES[tierFor(stats)]}
        </span>
      </div>
      <MiniBars days={days} />
      <p className="text-xs text-gray-400 mt-1 leading-relaxed">{weekSentence(week)}</p>
    </div>
  );
}

function MiniBars({ days }: { days: TrendDay[] }) {
  return (
    <div className="flex items-end gap-1 h-8 mt-2">
      {days.map((day) => (
        <div key={day.date} className="flex-1 h-full flex items-end justify-center">
          {day.answered > 0
            ? <div className="w-full rounded-sm bg-green-500/70" style={{ height: `${Math.max((day.correct / day.answered) * 100, 8)}%` }} />
            : <div className="w-1 h-1 rounded-full bg-gray-600" />}
        </div>
      ))}
    </div>
  );
}

function weekSentence(week: ReturnType<typeof compareWeeks>): string {
  const { recent, before } = week;
  if (recent.answered === 0) return before.answered === 0 ? '最近两周还没有这项的记录。' : `最近 7 天没练；再往前 7 天 ${before.answered} 题，正确率 ${percent(before)}。`;
  const now = `最近 7 天 ${recent.answered} 题，正确率 ${percent(recent)}，平均每题 ${averageTime(recent)}`;
  if (!week.accuracy) return `${now}。${before.answered > 0 ? `再往前 7 天只有 ${before.answered} 题，` : ''}两周都做够 5 题后会和前一周比。`;
  const speed = week.speed ? `，用时${week.speed}（前 7 天 ${averageTime(before)}）` : '';
  return `${now}。比前 7 天（${percent(before)}）${week.accuracy}${speed}。`;
}

function StatCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string | number }) {
  return (
    <div className="bg-[#1a3d26] rounded-xl p-4 border border-[#2a6b40]/30 flex items-center gap-3">
      <div className="bg-white/10 p-2 rounded-lg">{icon}</div>
      <div>
        <div className="text-lg font-bold text-white">{value}</div>
        <div className="text-xs text-gray-400">{label}</div>
      </div>
    </div>
  );
}

async function saveFile(fileName: string, text: string): Promise<'saved' | 'cancelled'> {
  const file = new File([text], fileName, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: '掼蛋训练器备份' });
      return 'saved';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}

function formatDate(key: string): string {
  const [year, month, day] = key.split('-').map(Number);
  const prefix = year === new Date().getFullYear() ? '' : `${year} 年 `;
  return `${prefix}${month} 月 ${day} 日`;
}

function formatTime(ms: number): string {
  const date = new Date(ms);
  return `${formatDate(getLocalDateKey(date))} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function BackupCard({ initialNotice, onDataChanged }: { initialNotice: Notice; onDataChanged: DataChanged }) {
  const input = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<Notice>(initialNotice);
  const [pending, setPending] = useState<{ data: StoredData; summary: BackupSummary } | null>(null);

  const doExport = async () => {
    const { fileName, text } = exportBackup(Date.now());
    if (await saveFile(fileName, text) === 'saved') {
      setNotice({ tone: 'ok', text: `已导出「${fileName}」。存到“文件”App 或发给自己的微信；换手机或浏览器数据被清掉时，用“导入备份”恢复。` });
    }
  };

  const chooseFile = async (file: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!file) return;
    const parsed = parseBackup(await file.text());
    setPending(parsed.ok ? { data: parsed.data, summary: parsed.summary } : null);
    setNotice(parsed.ok ? null : { tone: 'error', text: `没有导入：${parsed.reason}本机的进度没有变。` });
  };

  const confirmImport = () => {
    if (!pending) return;
    importBackup(pending.data);
    onDataChanged({ tone: 'ok', text: `已导入 ${formatTime(pending.summary.exportedAt)} 的备份。` });
  };

  const clearAll = () => {
    if (!confirm('清空后，这台手机上的训练记录、关卡进度和没打完的牌局都会删除，不能恢复。建议先导出备份。确定清空吗？')) return;
    clearTrainingData();
    onDataChanged({ tone: 'ok', text: '本机数据已清空。' });
  };

  return (
    <div className="bg-[#1a3d26] rounded-2xl p-4 border border-[#2a6b40]/50 space-y-3">
      <div>
        <h3 className="text-sm font-bold text-gray-300">备份</h3>
        <p className="text-xs text-gray-500 mt-1 leading-relaxed">进度只存在这台手机的浏览器里。建议每周导出一次，换手机或浏览器数据被清掉时可以导入恢复。</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={doExport} className="min-h-11 rounded-xl bg-yellow-500 text-[#0f2818] text-sm font-bold flex items-center justify-center gap-2">
          <Download className="w-4 h-4" />导出备份
        </button>
        <button type="button" onClick={() => input.current?.click()} className="min-h-11 rounded-xl bg-white/10 text-white text-sm font-bold flex items-center justify-center gap-2">
          <Upload className="w-4 h-4" />导入备份
        </button>
      </div>
      <input ref={input} type="file" accept="application/json,.json" className="hidden" onChange={(event) => chooseFile(event.target.files?.[0])} />

      {pending && (
        <div className="rounded-xl border border-yellow-500/40 bg-yellow-500/10 p-3 space-y-3">
          <p className="text-sm text-white leading-relaxed">
            这份备份导出于 {formatTime(pending.summary.exportedAt)}：已学 {pending.summary.lessons} 节短课，答过 {pending.summary.answered} 题
            {pending.summary.lastActiveDate ? `，最后练习是 ${formatDate(pending.summary.lastActiveDate)}` : ''}。
          </p>
          <p className="text-xs text-yellow-200">导入后，本机现在的进度会整个换成这份备份。</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={confirmImport} className="min-h-11 rounded-xl bg-yellow-500 text-[#0f2818] text-sm font-bold">换成这份备份</button>
            <button type="button" onClick={() => setPending(null)} className="min-h-11 rounded-xl bg-white/10 text-white text-sm">取消</button>
          </div>
        </div>
      )}

      {notice && (
        <p role="status" className={`text-xs leading-relaxed rounded-lg p-2 ${notice.tone === 'ok' ? 'bg-green-500/10 text-green-200' : 'bg-red-500/10 text-red-200'}`}>
          {notice.tone === 'ok' ? '✓ ' : '✗ '}{notice.text}
        </p>
      )}

      <button type="button" onClick={clearAll} className="w-full min-h-11 rounded-xl bg-white/5 text-gray-400 text-sm flex items-center justify-center gap-2">
        <Trash2 className="w-4 h-4" />清空本机数据
      </button>
    </div>
  );
}
