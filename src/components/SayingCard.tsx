import type { Saying } from '@/domain/sayings';

export function SayingCard({ saying, showWhy = true }: { saying: Saying; showWhy?: boolean }) {
  return (
    <div className="space-y-1.5 rounded-xl bg-secondary p-3 text-sm">
      <div>
        <span className="font-bold text-foreground">“{saying.name}”</span>
        {saying.aliases.length > 0 && <span className="ml-2 text-xs text-muted-foreground">也叫“{saying.aliases.join('”、“')}”</span>}
      </div>
      <p className="text-foreground/90"><span className="font-semibold text-primary">意思：</span>{saying.meaning}</p>
      {showWhy && <p className="text-foreground/90"><span className="font-semibold text-primary">为什么：</span>{saying.why}</p>}
      <p className="text-foreground/90"><span className="font-semibold text-warning-foreground">别照搬：</span>{saying.except}</p>
    </div>
  );
}
