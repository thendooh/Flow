import { useEffect, useState } from 'react';
import { CircleCheck, Info } from 'lucide-react';

const subs = new Set();
/** toast('Saved') or toast('Deleted', true, { label: 'Undo', onClick }) */
export function toast(message, ok = true, action = null) {
  subs.forEach((fn) => fn({ message, ok, action, id: Date.now() + Math.random() }));
}

export default function ToastHost() {
  const [t, setT] = useState(null);
  useEffect(() => {
    const fn = (x) => setT(x);
    subs.add(fn);
    return () => subs.delete(fn);
  }, []);
  useEffect(() => {
    if (!t) return undefined;
    const id = setTimeout(() => setT(null), t.action ? 5000 : 3200);
    return () => clearTimeout(id);
  }, [t]);
  if (!t) return null;
  const Icon = t.ok ? CircleCheck : Info;
  return (
    <div key={t.id} className="animate-toast fixed left-1/2 z-[60] -translate-x-1/2 w-[calc(100%-32px)] max-w-sm" style={{ top: 'calc(env(safe-area-inset-top) + 8px)' }} role="status" onClick={() => setT(null)}>
      <div className="flex items-center gap-2.5 rounded-2xl bg-card/95 px-4 py-3 shadow-md ring-1 ring-separator backdrop-blur-xl">
        <Icon size={20} className={t.ok ? 'shrink-0 text-success' : 'shrink-0 text-accent'} />
        <p className="flex-1 text-[15px] leading-snug">{t.message}</p>
        {t.action && (
          <button
            className="-my-2 -mr-2 min-h-[44px] shrink-0 px-3 text-[15px] font-semibold text-accent"
            onClick={(e) => {
              e.stopPropagation();
              t.action.onClick();
              setT(null);
            }}
          >
            {t.action.label}
          </button>
        )}
      </div>
    </div>
  );
}
