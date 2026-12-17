import { AppButton, AppCard, SubHeader } from '@/components/app';
import { RULESET_ID, RULES_OVERVIEW } from '@/domain/guandanRules';

const APP_VERSION = '0.5.0（工程瘦身与架构清理 · 2026-12-17）';

export function AboutPage({ onBack }: { onBack: () => void }) {
  return (
    <div className="space-y-4">
      <SubHeader title="关于" onClose={onBack} closeLabel="返回" />
      <AppCard className="space-y-2">
        <h2 className="text-xl font-bold text-foreground">掼蛋训练器</h2>
        <p className="text-sm text-muted-foreground">个人练习工具：每天练一会儿，目标是跟朋友打牌过得去。不保证提升，也不替代真人对局。</p>
      </AppCard>
      <AppCard className="space-y-2 text-sm">
        <Row label="开发者" value="Glen Tang" />
        <Row label="应用版本" value={APP_VERSION} />
        <Row label="规则版本" value={RULESET_ID} />
        <Row label="规则说明" value={RULES_OVERVIEW.deck} />
      </AppCard>
      <AppCard className="space-y-2 text-sm leading-relaxed text-muted-foreground">
        <p>训练进度、错题和牌局存档只保存在这台手机的浏览器里，没有账号，也不会上传到服务器。</p>
        <p>教练牌桌里的电脑玩家是基础水平：只看自己的手牌和桌面上的公开信息，提示只是建议。</p>
        <p>换手机或清除浏览器数据前，请先到「进度」页导出备份。</p>
      </AppCard>
      <AppButton variant="secondary" block onClick={onBack}>返回</AppButton>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-border/60 py-2 last:border-0">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="text-right font-medium text-foreground">{value}</span>
    </div>
  );
}
