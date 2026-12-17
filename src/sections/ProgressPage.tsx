import { useRef, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Gamepad2,
  Info,
  ShieldAlert,
  Target,
  Trash2,
  TrendingUp,
  Trophy,
  Upload,
} from 'lucide-react';
import { AppButton, AppCard, Chip, ConfirmDialog } from '@/components/app';
import { TIER_NAMES } from '@/domain/quizTypes';
import { clearTrainingData, getAccuracy, getLocalDateKey, loadStats, loadTraining, recordBackupTime } from '@/lib/storage';
import {
  abilityAccuracy,
  ABILITY_NAMES,
  isGraduated,
  isWeak,
  recentAverageMs,
  shouldRemindBackup,
  tierFor,
} from '@/lib/dailyTraining';
import { averageTime, compareWeeks, percent, trendDays } from '@/lib/progressTrend';
import type { TrendDay } from '@/lib/progressTrend';
import { exportBackup, importBackup, parseBackup } from '@/lib/backup';
import type { BackupSummary } from '@/lib/backup';
import type { StoredData } from '@/lib/storage';
import { dismissBackupReminder, loadUiPrefs } from '@/lib/uiPrefs';
import type { AbilityKey, TrainingData } from '@/types/training';
import { cn } from '@/lib/utils';

type Notice = { tone: 'ok' | 'error'; text: string } | null;
type DataChanged = (notice: Notice) => void;

export function ProgressPage({
  onOpenAbout,
  onPracticeAbility,
}: {
  onOpenAbout?: () => void;
  onPracticeAbility?: (ability: AbilityKey) => void;
}) {
  const [reload, setReload] = useState<{ version: number; notice: Notice }>({ version: 0, notice: null });
  const onDataChanged: DataChanged = (notice) => setReload((value) => ({ version: value.version + 1, notice }));
  return (
    <ProgressContent
      key={reload.version}
      notice={reload.notice}
      onDataChanged={onDataChanged}
      onOpenAbout={onOpenAbout}
      onPracticeAbility={onPracticeAbility}
    />
  );
}

function ProgressContent({
  notice,
  onDataChanged,
  onOpenAbout,
  onPracticeAbility,
}: {
  notice: Notice;
  onDataChanged: DataChanged;
  onOpenAbout?: () => void;
  onPracticeAbility?: (ability: AbilityKey) => void;
}) {
  const [stats] = useState(() => loadStats());
  const [training] = useState(() => loadTraining());
  const [dismissedAt, setDismissedAt] = useState(() => loadUiPrefs().backupReminderDismissedAt);
  const today = getLocalDateKey(new Date());
  const practised = (Object.keys(ABILITY_NAMES) as AbilityKey[]).filter((key) => (training.abilities[key]?.attempts ?? 0) > 0);
  const hasDailyRecords = Object.keys(training.daily).length > 0;
  const hasTableGames = training.tableStats.games > 0;
  const showBackupReminder = shouldRemindBackup({
    totalAttempts: stats.totalAttempts,
    sessionCount: training.sessionCount,
    lastBackupAt: training.lastBackupAt,
    dismissedAt,
  });

  if (stats.totalAttempts === 0 && practised.length === 0 && !hasTableGames && !hasDailyRecords) {
    return (
      <div className="space-y-5">
        <AppCard className="flex flex-col items-center py-10 text-center text-muted-foreground">
          <Trophy className="mb-3 h-12 w-12 opacity-30" />
          <p className="text-sm">还没有训练记录</p>
          <p className="mt-2 text-xs">去首页开始今天的训练；换了手机可以在下面导入备份</p>
        </AppCard>
        <BackupCard training={training} initialNotice={notice} onDataChanged={onDataChanged} />
        {onOpenAbout && <AboutLink onOpen={onOpenAbout} />}
      </div>
    );
  }

  const winRate = hasTableGames ? Math.round((training.tableStats.wins / training.tableStats.games) * 100) : 0;

  return (
    <div className="space-y-5">
      {showBackupReminder && (
        <AppCard className="border-warning/35 bg-warning/10">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning-foreground" />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-sm leading-relaxed text-foreground">
                {training.lastBackupAt
                  ? '已经超过 7 天没备份了，滑到下面可以顺手导出或复制存一份。'
                  : '还没做过备份，滑到下面可以导出文件或复制文字保存进度。'}
              </p>
              <AppButton
                variant="ghost"
                className="px-2 text-xs text-muted-foreground"
                onClick={() => {
                  const ts = Date.now();
                  dismissBackupReminder(ts);
                  setDismissedAt(ts);
                }}
              >
                7 天后再提醒
              </AppButton>
            </div>
          </div>
        </AppCard>
      )}

      <div className="grid grid-cols-2 gap-3">
        <StatCard icon={<Target className="h-5 w-5 text-primary" />} label="总题数" value={stats.totalAttempts} />
        <StatCard icon={<TrendingUp className="h-5 w-5 text-ok" />} label="正确率" value={`${getAccuracy(stats)}%`} />
        <StatCard icon={<Calendar className="h-5 w-5 text-sky-600" />} label="连续天数" value={stats.streakDays} />
        <StatCard icon={<Trophy className="h-5 w-5 text-warning" />} label="正确题数" value={stats.correctAttempts} />
      </div>

      {hasTableGames && (
        <AppCard className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-accent p-2 text-accent-foreground">
              <Gamepad2 className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-foreground">教练牌桌战绩</div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                已打 {training.tableStats.games} 副 · 你们队头游 {training.tableStats.wins} 副（{winRate}%）
              </div>
            </div>
          </div>
        </AppCard>
      )}

      <OverallChart training={training} today={today} />

      {practised.length > 0 && (
        <AppCard>
          <h3 className="text-sm font-bold text-foreground">各项能力的变化</h3>
          <p className="mt-1 mb-3 text-xs text-muted-foreground">柱子是每天的正确率，没练的日子是一个点；可点右侧「去练」直达专项。</p>
          <div className="space-y-5">
            {practised.map((key) => (
              <AbilityTrend
                key={key}
                ability={key}
                training={training}
                today={today}
                onPractice={onPracticeAbility ? () => onPracticeAbility(key) : undefined}
              />
            ))}
          </div>
        </AppCard>
      )}

      <BackupCard training={training} initialNotice={notice} onDataChanged={onDataChanged} />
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

function AbilityTrend({
  ability,
  training,
  today,
  onPractice,
}: {
  ability: AbilityKey;
  training: TrainingData;
  today: string;
  onPractice?: () => void;
}) {
  const stats = training.abilities[ability]!;
  const days = trendDays(training.daily, today, ability);
  const week = compareWeeks(days);
  const accuracy = abilityAccuracy(stats);
  const avgMs = recentAverageMs(stats);
  const weak = isWeak(stats);
  const graduated = isGraduated(ability, stats);

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-bold text-foreground">{ABILITY_NAMES[ability]}</span>
            {weak && <Chip tone="warn">多练</Chip>}
            {!weak && graduated && <Chip tone="primary">已毕业</Chip>}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            近 {stats.recent.length} 题 {accuracy === null ? '—' : `${Math.round(accuracy * 100)}%`}
            {avgMs !== null ? ` · ${Math.round(avgMs / 1000)} 秒` : ''} · {TIER_NAMES[tierFor(stats)]}
          </p>
        </div>
        {onPractice && (
          <button
            type="button"
            onClick={onPractice}
            className="flex min-h-11 shrink-0 items-center gap-1 rounded-xl border border-border bg-secondary px-3 text-xs font-bold text-foreground active:bg-secondary/70"
          >
            去练
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <MiniBars days={days} today={today} />
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{weekSentence(week)}</p>
      {graduated && (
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

function BackupCard({
  training,
  initialNotice,
  onDataChanged,
}: {
  training: TrainingData;
  initialNotice: Notice;
  onDataChanged: DataChanged;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<Notice>(initialNotice);
  const [pending, setPending] = useState<{ data: StoredData; summary: BackupSummary } | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [lastBackupAt, setLastBackupAt] = useState<number | undefined>(training.lastBackupAt);
  const [textFallbackOpen, setTextFallbackOpen] = useState(false);
  const [manualCopyText, setManualCopyText] = useState<string | null>(null);
  const [pasteText, setPasteText] = useState('');

  const doExport = async () => {
    const now = Date.now();
    const { fileName, text } = exportBackup(now);
    if (await saveFile(fileName, text) === 'saved') {
      recordBackupTime(now);
      setLastBackupAt(now);
      setNotice({ tone: 'ok', text: `已导出「${fileName}」。存到“文件”App 或发给自己的微信；换手机或浏览器数据被清掉时，用“导入备份”恢复。` });
    }
  };

  const doCopyJson = async () => {
    const now = Date.now();
    const { text } = exportBackup(now);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        recordBackupTime(now);
        setLastBackupAt(now);
        setManualCopyText(null);
        setNotice({ tone: 'ok', text: '已复制备份文字到剪贴板，可以粘贴到微信收藏或备忘录保存。' });
        return;
      }
    } catch {
      // 某些手机 WebView 禁用了剪贴板写入，降级到手动选中复制
    }
    setManualCopyText(text);
    setNotice({ tone: 'ok', text: '当前浏览器不支持自动复制，请长按下方文本框全选并复制。' });
  };

  const MAX_BACKUP_BYTES = 2 * 1024 * 1024;

  const parseAndStage = (text: string) => {
    if (text.length > MAX_BACKUP_BYTES) {
      setPending(null);
      setNotice({ tone: 'error', text: '没有导入：内容太长，不是训练器的备份。本机的进度没有变。' });
      return;
    }
    const parsed = parseBackup(text);
    setPending(parsed.ok ? { data: parsed.data, summary: parsed.summary } : null);
    setNotice(parsed.ok ? null : { tone: 'error', text: `没有导入：${parsed.reason}本机的进度没有变。` });
  };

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
    parseAndStage(text);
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
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-foreground">备份</h3>
          <span className="text-xs text-muted-foreground">
            {lastBackupAt ? `上次备份：${formatTime(lastBackupAt)}` : '尚未备份过'}
          </span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">进度只存在这台手机的浏览器里。建议每周导出一次，换手机或浏览器数据被清掉时可以导入恢复。</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <AppButton onClick={doExport}><Download className="h-4 w-4" />导出备份</AppButton>
        <AppButton variant="secondary" onClick={() => input.current?.click()}><Upload className="h-4 w-4" />导入备份</AppButton>
      </div>
      <input ref={input} type="file" accept="application/json,.json" className="hidden" onChange={(event) => chooseFile(event.target.files?.[0])} />

      <div className="border-t border-border/70 pt-2">
        <button
          type="button"
          aria-expanded={textFallbackOpen}
          onClick={() => setTextFallbackOpen((value) => !value)}
          className="flex min-h-11 w-full items-center justify-between text-xs font-semibold text-muted-foreground"
        >
          <span>文件导出或导入遇到问题？改用文字备份</span>
          {textFallbackOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        {textFallbackOpen && (
          <div className="mt-2 space-y-3 rounded-xl bg-secondary/50 p-3">
            <AppButton variant="secondary" block onClick={doCopyJson}>
              <Copy className="h-4 w-4" />复制备份文字（JSON）
            </AppButton>
            {manualCopyText && (
              <div className="space-y-2">
                <textarea
                  readOnly
                  rows={3}
                  value={manualCopyText}
                  onFocus={(event) => event.currentTarget.select()}
                  aria-label="备份文字"
                  className="w-full rounded-lg border border-border bg-card p-2 font-mono text-xs text-foreground"
                />
                <AppButton
                  variant="ghost"
                  block
                  className="text-xs"
                  onClick={() => {
                    const now = Date.now();
                    recordBackupTime(now);
                    setLastBackupAt(now);
                    setManualCopyText(null);
                    setNotice({ tone: 'ok', text: '已记下本次备份时间。' });
                  }}
                >
                  我已复制好了
                </AppButton>
              </div>
            )}
            <div className="space-y-2 border-t border-border/70 pt-3">
              <label htmlFor="paste-backup-json" className="block text-xs font-semibold text-foreground">
                从文字恢复（粘贴之前复制的备份文字）
              </label>
              <textarea
                id="paste-backup-json"
                rows={3}
                value={pasteText}
                onChange={(event) => setPasteText(event.target.value)}
                placeholder="把整段备份文字粘贴在这里…"
                className="w-full rounded-lg border border-border bg-card p-2 font-mono text-xs text-foreground"
              />
              <AppButton
                variant="secondary"
                block
                disabled={pasteText.trim().length === 0}
                onClick={() => parseAndStage(pasteText.trim())}
              >
                校验并准备导入
              </AppButton>
            </div>
          </div>
        )}
      </div>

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
