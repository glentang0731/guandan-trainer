import { useCallback, useEffect, useState } from 'react';
import { AppButton } from '@/components/app';
import { markOnboardingDone } from '@/lib/uiPrefs';

const PAGES = [
  {
    title: '每天一节就够',
    body: '首页点「开始今天的训练」，大约 25 分钟：短课、判断题、理牌或记牌，再打一副。时间少就选「只练 10 分钟」。',
  },
  {
    title: '想单独练或打牌，去「训练」',
    body: '按「短课与专项」「理牌与记牌」「教练牌桌」分成三栏：随时看全部短课、补弱项、理牌记牌，或直接上桌打整局。',
  },
  {
    title: '数据只在这台手机',
    body: '没有账号、不能云同步。建议偶尔到「进度」页导出备份。想把网页加到主屏幕：用 Safari 打开后点分享 → 添加到主屏幕。',
  },
] as const;

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const page = PAGES[index];
  const last = index === PAGES.length - 1;

  const finish = useCallback(() => {
    markOnboardingDone();
    onDone();
  }, [onDone]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') finish();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [finish]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-4 sm:items-center"
      style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="onboarding-title" className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-soft">
        <p className="text-xs font-semibold text-primary">欢迎 · {index + 1}/{PAGES.length}</p>
        <h2 id="onboarding-title" className="mt-2 text-xl font-bold text-foreground">{page.title}</h2>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{page.body}</p>
        <div className="mt-6 flex gap-2">
          <AppButton variant="ghost" className="flex-1" onClick={finish}>跳过</AppButton>
          <AppButton className="flex-[2]" onClick={() => (last ? finish() : setIndex((value) => value + 1))}>
            {last ? '开始用' : '下一页'}
          </AppButton>
        </div>
      </div>
    </div>
  );
}
