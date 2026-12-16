/** 界面偏好（与训练进度分开存，不进备份）。 */

const KEY = 'guandan_trainer_ui';

export interface UiPrefs {
  onboardingDone: boolean;
}

const DEFAULTS: UiPrefs = { onboardingDone: false };

function read(): UiPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw) as Partial<UiPrefs>;
    return { onboardingDone: !!parsed.onboardingDone };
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
