import { useRef, useState } from 'react';
import { Trophy, TrendingUp, Calendar, Target, Download, Upload, Trash2, Info } from 'lucide-react';
import { AppButton, AppCard, ConfirmDialog } from '@/components/app';
import { TIER_NAMES } from '@/domain/quiz';
import { clearTrainingData, getAccuracy, getLocalDateKey, loadStats, loadTraining } from '@/lib/storage';
import { abilityAccuracy, ABILITY_NAMES, isGraduated, tierFor } from '@/lib/dailyTraining';
import { averageTime, compareWeeks, percent, trendDays } from '@/lib/progressTrend';
import type { TrendDay } from '@/lib/progressTrend';
import { exportBackup, importBackup, parseBackup } from '@/lib/backup';
import type { BackupSummary } from '@/lib/backup';
import type { StoredData } from '@/lib/storage';
import type { AbilityKey, TrainingData } from '@/types/training';
import { cn } from '@/lib/utils';

type Notice = { tone: 'ok' | 'error'; text: string } | null;
type DataChanged = (notice: Notice) => void;

export function ProgressPage({ onOpenAbout }: { onOpenAbout?: () => void }) {
  const [reload, setReload] = useState<{ version: number; notice: Notice }>({ version: 0, notice: null });
  const onDataChanged: DataChanged = (notice) => setReload((value) => ({ version: value.version + 1, notice }));
  return <ProgressContent key={reload.version} notice={reload.notice} onDataChanged={onDataChanged} onOpenAbout={onOpenAbout} />;
}

function ProgressContent({
  notice,
  onDataChanged,
  onOpenAbout,
}: {
  notice: Notice;
  onDataChanged: DataChanged;
  onOpenAbout?: () => void;
}) {
  const [stats] = useState(() => loadStats());
  const [training] = useState(() => loadTraining());
  const today = getLocalDateKey(new Date());
  const practised = (Object.keys(ABILITY_NAMES) as AbilityKey[]).filter((key) => (training.abilities[key]?.attempts ?? 0) > 0);

  if (stats.totalAttempts === 0 && practised.length === 0) {
    return (
      <div className="space-y-5">
        <AppCard className="flex flex-col items-center py-10 text-center text-muted-foreground">
          <Trophy className="mb-3 h-12 w-12 opacity-30" />
          <p className="text-sm">还没有训练记录</p>
          <p className="mt-2 text-xs">去首页开始今天的训练；换了手机可以在下面导入备份</p>
        </AppCard>
        <BackupCard initialNotice={notice} onDataChanged={onDataChanged} />
        {onOpenAbout && <AboutLink onOpen={onOpenAbout} />}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <StatCard icon={<Target className="h-5 w-5 text-primary" />} label="总题数" value={stats.totalAttempts} />
        <StatCard icon={<TrendingUp className="h-5 w-5 text-ok" />} label="正确率" value={`${getAccuracy(stats)}%`} />
        <StatCard icon={<Calendar className="h-5 w-5 text-sky-600" />} label="连续天数" value={stats.streakDays} />
        <StatCard icon={<Trophy className="h-5 w-5 text-warning" />} label="正确题数" value={stats.correctAttempts} />
      </div>

      <OverallChart training={training} today={today} />

      {practised.length > 0 && (
        <AppCard>
          <h3 className="text-sm font-bold text-foreground">各项能力的变化</h3>
          <p className="mt-1 mb-3 text-xs text-muted-foreground">柱子是每天的正确率，没练的日子是一个点。</p>
          <div className="space-y-5">
            {practised.map((key) => <AbilityTrend key={key} ability={key} training={training} today={today} />)}
          </div>
        </AppCard>
      )}

      <BackupCard initialNotice={notice} onDataChanged={onDataChanged} />
      {onOpenAbout && <AboutLink onOpen={onOpenAbout} />}
    </div>
  );
}

function AboutLink({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="flex min-h-11 w-full items-center justify-center gap-2 text-sm font-semibold text-muted-foreground">
      <Info className="h-4 w-4" />关于本应用
    </button>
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
    <AppCard>
      <h3 className="text-sm font-bold text-foreground">最近 14 天练了多少</h3>
      <p className="mt-1 mb-3 text-xs text-muted-foreground">
        柱子高低是题数，绿色部分是答对的。
        {startsInside && (firstRecorded ? `从 ${formatDate(firstRecorded)} 开始记，之前的练习不在图里。` : '从今天开始按天记录。')}
      </p>
      <div className="flex h-32 items-stretch justify-between gap-1">
        {days.map((day) => (
          <div key={day.date} className="flex flex-1 flex-col items-center gap-1" aria-label={`${day.date}：${day.answered} 题，答对 ${day.correct}`}>
            <div className="h-3.5 text-[9px] leading-none text-muted-foreground">{day.answered > 0 ? day.answered : ''}</div>
            <div className="flex w-full flex-1 items-end">
              <div className="relative w-full rounded-t bg-secondary" style={{ height: `${day.answered > 0 ? Math.max((day.answered / maxDay) * 100, 8) : 3}%` }}>
                {day.answered > 0 && (
                  <div className="absolute bottom-0 left-0 right-0 rounded-t bg-primary/70" style={{ height: `${(day.correct / day.answered) * 100}%` }} />
                )}
              </div>
            </div>
            <div className={cn('text-[10px] leading-none', day.date === today ? 'font-bold text-primary' : 'text-muted-foreground')}>{dayLabel(day.date, today)}</div>
          </div>
        ))}
      </div>
    </AppCard>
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
        <span className="text-sm font-bold text-foreground">{ABILITY_NAMES[ability]}</span>
        <span className="text-xs text-muted-foreground">
          近 {stats.recent.length} 题 {accuracy === null ? '—' : `${Math.round(accuracy * 100)}%`} · {TIER_NAMES[tierFor(stats)]}
        </span>
      </div>
      <MiniBars days={days} today={today} />
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{weekSentence(week)}</p>
      {isGraduated(ability, stats) && (
        <p className="mt-1 text-xs leading-relaxed text-primary">已毕业：挑战档最近 20 题答对九成以上，每日训练不再出这类题。</p>
      )}
    </div>
  );
}

function MiniBars({ days, today }: { days: TrendDay[]; today: string }) {
  const active = days.filter((day) => day.answered > 0).length;
  return (
    <div
      role="img"
      aria-label={`最近 14 天每日正确率（练过 ${active} 天，最右侧是今天）`}
      className="mt-2 flex h-8 items-end gap-1"
    >
      {days.map((day) => {
        const isToday = day.date === today;
        return (
          <div key={day.date} className="flex h-full flex-1 items-end justify-center">
            {day.answered > 0
              ? <div className={cn('w-full rounded-sm', isToday ? 'bg-primary' : 'bg-primary/70')} style={{ height: `${Math.max((day.correct / day.answered) * 100, 8)}%` }} />
              : <div className={cn('h-1 w-1 rounded-full', isToday ? 'bg-primary/60' : 'bg-border')} />}
          </div>
        );
      })}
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
    <AppCard className="flex items-center gap-3">
      <div className="rounded-lg bg-secondary p-2">{icon}</div>
      <div>
        <div className="text-lg font-bold text-foreground">{value}</div>
        <div className="text-xs text-muted-foreground">{label}</div>
      </div>
    </AppCard>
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
  const [clearOpen, setClearOpen] = useState(false);

  const doExport = async () => {
    const { fileName, text } = exportBackup(Date.now());
    if (await saveFile(fileName, text) === 'saved') {
      setNotice({ tone: 'ok', text: `已导出「${fileName}」。存到“文件”App 或发给自己的微信；换手机或浏览器数据被清掉时，用“导入备份”恢复。` });
    }
  };

  const MAX_BACKUP_BYTES = 2 * 1024 * 1024;

  const chooseFile = async (file: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      setPending(null);
      setNotice({ tone: 'error', text: '没有导入：这个文件太大，不是训练器的备份文件。本机的进度没有变。' });
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setPending(null);
      setNotice({ tone: 'error', text: '没有导入：无法读取这个文件（如果存在云端，请先下载到本机再选）。本机的进度没有变。' });
      return;
    }
    const parsed = parseBackup(text);
    setPending(parsed.ok ? { data: parsed.data, summary: parsed.summary } : null);
    setNotice(parsed.ok ? null : { tone: 'error', text: `没有导入：${parsed.reason}本机的进度没有变。` });
  };

  const confirmImport = () => {
    if (!pending) return;
    try {
      importBackup(pending.data);
      onDataChanged({ tone: 'ok', text: `已导入 ${formatTime(pending.summary.exportedAt)} 的备份。` });
    } catch (error) {
      const reason = error instanceof Error ? error.message : '保存失败。';
      setNotice({ tone: 'error', text: `没有导入：${reason}` });
    }
  };

  const clearAll = () => {
    clearTrainingData();
    setClearOpen(false);
    onDataChanged({ tone: 'ok', text: '本机数据已清空。' });
  };

  return (
    <AppCard className="space-y-3">
      <div>
        <h3 className="text-sm font-bold text-foreground">备份</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">进度只存在这台手机的浏览器里。建议每周导出一次，换手机或浏览器数据被清掉时可以导入恢复。</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <AppButton onClick={doExport}><Download className="h-4 w-4" />导出备份</AppButton>
        <AppButton variant="secondary" onClick={() => input.current?.click()}><Upload className="h-4 w-4" />导入备份</AppButton>
      </div>
      <input ref={input} type="file" accept="application/json,.json" className="hidden" onChange={(event) => chooseFile(event.target.files?.[0])} />

      {pending && (
        <div className="space-y-3 rounded-xl border border-warning/30 bg-warning/10 p-3">
          <p className="text-sm leading-relaxed text-foreground">
            这份备份导出于 {formatTime(pending.summary.exportedAt)}：已学 {pending.summary.lessons} 节短课，答过 {pending.summary.answered} 题
            {pending.summary.lastActiveDate ? `，最后练习是 ${formatDate(pending.summary.lastActiveDate)}` : ''}。
          </p>
          <p className="text-xs text-warning-foreground">导入后，本机现在的进度会整个换成这份备份。</p>
          <div className="grid grid-cols-2 gap-2">
            <AppButton onClick={confirmImport}>换成这份备份</AppButton>
            <AppButton variant="secondary" onClick={() => setPending(null)}>取消</AppButton>
          </div>
        </div>
      )}

      {notice && (
        <p role="status" className={cn('rounded-lg p-2 text-xs leading-relaxed', notice.tone === 'ok' ? 'bg-ok/10 text-ok-foreground' : 'bg-destructive/10 text-destructive')}>
          {notice.tone === 'ok' ? '✓ ' : '✗ '}{notice.text}
        </p>
      )}

      <AppButton variant="ghost" block className="text-muted-foreground" onClick={() => setClearOpen(true)}>
        <Trash2 className="h-4 w-4" />清空本机数据
      </AppButton>

      <ConfirmDialog
        open={clearOpen}
        title="清空本机数据？"
        confirmLabel="确定清空"
        danger
        onCancel={() => setClearOpen(false)}
        onConfirm={clearAll}
      >
        清空后，这台手机上的训练记录、关卡进度和没打完的牌局都会删除，不能恢复。建议先导出备份。
      </ConfirmDialog>
    </AppCard>
  );
}
