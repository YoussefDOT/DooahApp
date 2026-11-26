import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { haptic } from '../lib/hooks';
import { back, useRouter } from '../lib/router';

/** Translucent floating bar: back button + title that fades in on scroll (iOS large-title pattern). */
export function TopBar({ title, showTitle = true, floating = false, right }: { title: string; showTitle?: boolean; floating?: boolean; right?: ReactNode }) {
  const canBack = useRouter((s) => s.stack.length > 1);
  return (
    <div className={`topbar ${floating ? 'is-floating' : ''} ${showTitle ? 'has-title' : ''}`}>
      <div className="topbar-side">
        {canBack && (
          <button
            className="icon-btn"
            aria-label="رجوع"
            onClick={() => {
              haptic();
              back();
            }}
          >
            <ChevronRight size={22} />
          </button>
        )}
      </div>
      {/* always mounted; fades in/out with a CSS transition when `has-title` flips (screens.css) */}
      <span className="topbar-title" aria-hidden={!showTitle}>
        {title}
      </span>
      <div className="topbar-side end">{right}</div>
    </div>
  );
}
