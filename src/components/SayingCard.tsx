import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { Saying } from '@/domain/sayings';

export function SayingCard({ saying, showWhy = true }: { saying: Saying; showWhy?: boolean | 'toggle' }) {
  const [whyOpen, setWhyOpen] = useState(false);

  return (
    <div className="space-y-1.5 rounded-xl bg-secondary p-3 text-sm">
      <div>
        <span className="font-bold text-foreground">“{saying.name}”</span>
        {saying.aliases.length > 0 && <span className="ml-2 text-xs text-muted-foreground">也叫“{saying.aliases.join('”、“')}”</span>}
      </div>
      <p className="text-foreground/90"><span className="font-semibold text-primary">意思：</span>{saying.meaning}</p>
      {showWhy === true && (
        <p className="text-foreground/90"><span className="font-semibold text-primary">为什么：</span>{saying.why}</p>
      )}
      <p className="text-foreground/90"><span className="font-semibold text-warning-foreground">别照搬：</span>{saying.except}</p>
      {showWhy === 'toggle' && (
        <div className="pt-0.5">
          <button
            type="button"
            aria-expanded={whyOpen}
            onClick={() => setWhyOpen((value) => !value)}
            className="flex min-h-11 items-center gap-1 text-xs font-semibold text-primary"
          >
            {whyOpen ? <><ChevronUp className="h-3.5 w-3.5" />收起原因</> : <><ChevronDown className="h-3.5 w-3.5" />为什么这样说？</>}
          </button>
          {whyOpen && (
            <p className="mt-1 rounded-lg bg-card px-2.5 py-2 text-xs leading-relaxed text-foreground/90">
              {saying.why}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
