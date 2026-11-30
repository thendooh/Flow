import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

/** iOS-style bottom sheet: rounded top, drag handle, drag-down to dismiss. */
export default function BottomSheet({ open, onClose, title, children, footer, tall }) {
  const [dy, setDy] = useState(0);
  const start = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    setDy(0);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);
  if (!open) return null;
  const onStart = (e) => (start.current = e.touches[0].clientY);
  const onMove = (e) => start.current !== null && setDy(Math.max(0, e.touches[0].clientY - start.current));
  const onEnd = () => {
    if (dy > 110) onClose();
    setDy(0);
    start.current = null;
  };
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="animate-fade absolute inset-0 bg-black/40" onClick={onClose} />
      <div
        className={`animate-sheet relative flex w-full max-w-lg flex-col rounded-t-2xl bg-grouped shadow-2xl ${tall ? 'h-[92dvh]' : 'max-h-[92dvh]'}`}
        style={{ transform: `translateY(${dy}px)`, transition: start.current === null ? 'transform 0.2s' : 'none' }}
      >
        <div onTouchStart={onStart} onTouchMove={onMove} onTouchEnd={onEnd} className="shrink-0 touch-none">
          <div className="mx-auto mb-1 mt-2 h-[5px] w-9 rounded-full bg-tertiary" />
          <div className="flex min-h-[44px] items-center justify-between px-4">
            <h2 className="truncate text-[17px] font-semibold">{title}</h2>
            <button onClick={onClose} aria-label="Close" className="-mr-2 flex h-11 w-11 items-center justify-center">
              <span className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-fill/20 text-secondary">
                <X size={16} strokeWidth={2.8} />
              </span>
            </button>
          </div>
        </div>
        <div className="no-scrollbar flex-1 overflow-y-auto overscroll-contain px-4 pb-4">{children}</div>
        {footer && <div className="pb-safe shrink-0 border-t border-separator/60 bg-grouped px-4 pt-3"><div className="pb-3">{footer}</div></div>}
        {!footer && <div className="pb-safe shrink-0" />}
      </div>
    </div>,
    document.body
  );
}
