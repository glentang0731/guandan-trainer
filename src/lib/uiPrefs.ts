import type { HandSortMode } from '@/lib/handLayout';

/** 界面偏好（与训练进度分开存，不进备份）。 */

const KEY = 'guandan_trainer_ui';
const VALID_SORT_MODES: readonly HandSortMode[] = ['power', 'suit', 'natural'];

export interface UiPrefs {
  onboardingDone: boolean;
  handSortMode: HandSortMode;
}

const DEFAULTS: UiPrefs = { onboardingDone: false, handSortMode: 'power' };

function read(): UiPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<UiPrefs>;
    const handSortMode = VALID_SORT_MODES.includes(parsed.handSortMode as HandSortMode)
      ? (parsed.handSortMode as HandSortMode)
      : 'power';
    return { onboardingDone: !!parsed.onboardingDone, handSortMode };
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
