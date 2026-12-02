import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';

const TRIGGER = 80;

/** Swipe down from the top of any tab to reload the app (gets the newest version). */
export default function PullToRefresh({ onRefresh }) {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const start = useRef(null);
  const dist = useRef(0);

  useEffect(() => {
    const down = (e) => {
      // Not inside an open sheet, and only when the page is scrolled to the very top.
      if (window.scrollY > 0 || e.touches.length !== 1 || e.target.closest?.('[role="dialog"]')) return (start.current = null);
      start.current = e.touches[0].clientY;
      dist.current = 0;
    };
    const move = (e) => {
      if (start.current == null) return;
      const dy = e.touches[0].clientY - start.current;
      if (dy <= 0 || window.scrollY > 0) {
        dist.current = 0;
        return setPull(0);
      }
      dist.current = Math.min(dy * 0.5, 120);
      setPull(dist.current);
    };
    const up = () => {
      if (start.current == null) return;
      start.current = null;
      if (dist.current >= TRIGGER) {
        setBusy(true);
        setPull(TRIGGER);
        onRefresh();
      } else setPull(0);
      dist.current = 0;
    };
    window.addEventListener('touchstart', down, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', up);
    window.addEventListener('touchcancel', up);
    return () => {
      window.removeEventListener('touchstart', down);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', up);
      window.removeEventListener('touchcancel', up);
    };
  }, [onRefresh]);

  if (!pull && !busy) return null;
  const ready = pull >= TRIGGER;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center" style={{ paddingTop: `calc(env(safe-area-inset-top) + ${Math.max(pull - 36, 4)}px)` }}>
      <span className="flex items-center gap-2 rounded-full bg-card px-3.5 py-2 text-[13px] font-medium text-secondary shadow-md">
        <RefreshCw size={16} className={busy ? 'animate-spin text-accent' : ready ? 'text-accent' : ''} style={busy ? undefined : { transform: `rotate(${pull * 3}deg)` }} />
        {busy ? 'Updating…' : ready ? 'Release to update' : 'Pull to update'}
      </span>
    </div>
  );
}
