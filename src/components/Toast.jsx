import { useEffect, useState } from 'react';
import { CircleCheck, Info } from 'lucide-react';

const subs = new Set();
export function toast(message, ok = true) {
  subs.forEach((fn) => fn({ message, ok, id: Date.now() + Math.random() }));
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
    const id = setTimeout(() => setT(null), 3200);
    return () => clearTimeout(id);
  }, [t]);
  if (!t) return null;
  const Icon = t.ok ? CircleCheck : Info;
  return (
    <div key={t.id} className="animate-toast fixed left-1/2 z-[60] w-[calc(100%-32px)] max-w-sm" style={{ top: 'calc(env(safe-area-inset-top) + 8px)' }} role="status" onClick={() => setT(null)}>
      <div className="flex items-center gap-2.5 rounded-2xl bg-card/95 px-4 py-3 shadow-lg ring-1 ring-separator/50 backdrop-blur-xl">
        <Icon size={20} className={t.ok ? 'shrink-0 text-success' : 'shrink-0 text-accent'} />
        <p className="text-[15px] font-medium leading-snug">{t.message}</p>
      </div>
    </div>
  );
}
