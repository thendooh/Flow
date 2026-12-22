import { useEffect, useState } from 'react';
import { Inbox, ChartPie, List, Settings, RefreshCw } from 'lucide-react';
import { useStore, runRecurring } from './data/store.js';
import InboxTab from './tabs/InboxTab.jsx';
import OverviewTab from './tabs/OverviewTab.jsx';
import TransactionsTab from './tabs/TransactionsTab.jsx';
import SettingsTab from './tabs/SettingsTab.jsx';
import ToastHost, { toast } from './components/Toast.jsx';
import PullToRefresh from './components/PullToRefresh.jsx';
import { handleLaunchIntake } from './features/connect/intake.js';
import { checkForUpdate, applyUpdate } from './utils/updates.js';

const TABS = [
  { id: 'inbox', label: 'Inbox', icon: Inbox },
  { id: 'overview', label: 'Overview', icon: ChartPie },
  { id: 'transactions', label: 'Transactions', icon: List },
  { id: 'settings', label: 'Settings', icon: Settings },
];

function initialTab() {
  try {
    const t = sessionStorage.getItem('fb.tab');
    if (TABS.some((x) => x.id === t)) return t;
  } catch {
    /* ignore */
  }
  return 'inbox';
}

export default function App() {
  const state = useStore();
  const [tab, setTab] = useState(initialTab);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const unread = state.transactions.filter((t) => t.status === 'unlabeled').length;
  const appearance = state.settings.appearance || 'light';
  useEffect(() => {
    document.documentElement.dataset.theme = appearance;
    const dark = appearance === 'dark' || (appearance === 'auto' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#000000' : '#F8F8FB');
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', dark ? 'dark' : 'light');
  }, [appearance]);

  useEffect(() => {
    const logRepeats = () => {
      const n = runRecurring();
      if (n) toast(`Logged ${n} monthly repeat${n === 1 ? '' : 's'}`);
    };
    const lookForUpdate = () => checkForUpdate().then((b) => b && setUpdateReady(true));
    lookForUpdate();
    try {
      if (new URLSearchParams(window.location.search).has('updated')) {
        window.history.replaceState(null, '', window.location.pathname + window.location.hash);
        toast('FlowBudget is up to date');
      }
    } catch {
      /* ignore */
    }
    logRepeats();
    const processIntake = () => {
      const r = handleLaunchIntake();
      if (r) {
        toast(r.message, r.ok);
        setTab('inbox');
      }
    };
    processIntake();
    const onVisible = () => {
      // Shortcuts may re-open the already running web app with a new #pay= / #sms= / #email= link
      if (document.visibilityState !== 'visible') return;
      lookForUpdate();
      logRepeats();
      processIntake();
    };
    const onHash = () => processIntake();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('hashchange', onHash);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem('fb.tab', tab);
    } catch {
      /* ignore */
    }
    window.scrollTo(0, 0);
  }, [tab]);

  const go = (id) => setTab(id);

  return (
    <div className="mx-auto min-h-[100dvh] w-full max-w-lg overflow-x-hidden bg-grouped">
      <ToastHost />
      <PullToRefresh onRefresh={applyUpdate} />
      {updateReady && (
        <button onClick={applyUpdate} className="pt-safe sticky top-0 z-40 flex w-full items-center justify-center gap-2 bg-accent px-4 py-2.5 text-[15px] font-medium text-white">
          <RefreshCw size={17} /> New version ready. Tap to update.
        </button>
      )}
      <main>
        {tab === 'inbox' && <InboxTab state={state} goConnect={() => { setTab('settings'); setWizardOpen(true); }} />}
        {tab === 'overview' && <OverviewTab state={state} />}
        {tab === 'transactions' && <TransactionsTab state={state} />}
        {tab === 'settings' && <SettingsTab state={state} wizardOpen={wizardOpen} setWizardOpen={setWizardOpen} />}
      </main>
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-separator/60 bg-card/80 backdrop-blur-xl" aria-label="Tabs">
        <div className="mx-auto flex max-w-lg">
          {TABS.map(({ id, label, icon: Icon }) => {
            const on = tab === id;
            return (
              <button key={id} onClick={() => go(id)} aria-current={on ? 'page' : undefined} className={`relative flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 pt-1.5 ${on ? 'text-accent' : 'text-secondary'}`}>
                <span className="relative">
                  <Icon size={25} strokeWidth={on ? 2.3 : 1.9} />
                  {id === 'inbox' && unread > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[11px] font-semibold text-white">{unread > 99 ? '99+' : unread}</span>
                  )}
                </span>
                <span className="text-[10px] font-medium">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
