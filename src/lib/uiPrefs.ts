import type { HandSortMode } from '@/lib/handLayout';

/** 界面偏好（与训练进度分开存，不进备份）。 */

const KEY = 'guandan_trainer_ui';
const VALID_SORT_MODES: readonly HandSortMode[] = ['power', 'suit', 'natural'];

export type ReplaySpeed = 0.75 | 1 | 1.5;
export const REPLAY_SPEEDS: readonly ReplaySpeed[] = [0.75, 1, 1.5];

export interface UiPrefs {
  onboardingDone: boolean;
  handSortMode: HandSortMode;
  replaySpeed: ReplaySpeed;
  /** 点击“7 天后再提醒”备份提示的时间戳（毫秒）。 */
  backupReminderDismissedAt: number;
}

const DEFAULTS: UiPrefs = {
  onboardingDone: false,
  handSortMode: 'power',
  replaySpeed: 1,
  backupReminderDismissedAt: 0,
};

function read(): UiPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<UiPrefs>;
    const handSortMode = VALID_SORT_MODES.includes(parsed.handSortMode as HandSortMode)
      ? (parsed.handSortMode as HandSortMode)
      : 'power';
    const replaySpeed = REPLAY_SPEEDS.includes(parsed.replaySpeed as ReplaySpeed)
      ? (parsed.replaySpeed as ReplaySpeed)
      : 1;
    const backupReminderDismissedAt = typeof parsed.backupReminderDismissedAt === 'number'
      && Number.isFinite(parsed.backupReminderDismissedAt)
      && parsed.backupReminderDismissedAt >= 0
      ? parsed.backupReminderDismissedAt
      : 0;
    return {
      onboardingDone: !!parsed.onboardingDone,
      handSortMode,
      replaySpeed,
      backupReminderDismissedAt,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

function write(prefs: UiPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // 隐私模式或存储空间满时跳过写入，不中断页面
  }
}

export function loadUiPrefs(): UiPrefs {
  return read();
}

export function markOnboardingDone(): void {
  write({ ...read(), onboardingDone: true });
}

export function setHandSortMode(handSortMode: HandSortMode): void {
  write({ ...read(), handSortMode });
}

export function setReplaySpeed(replaySpeed: ReplaySpeed): void {
  write({ ...read(), replaySpeed });
}

export function dismissBackupReminder(now = Date.now()): void {
  write({ ...read(), backupReminderDismissedAt: now });
}
