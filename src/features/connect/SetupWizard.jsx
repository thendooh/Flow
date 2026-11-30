import { useState } from 'react';
import { Share, SquarePlus, Copy, Check, MessageSquare, Wallet, Zap, Link as LinkIcon, ClipboardPaste, ChevronDown, ChevronLeft, ChevronRight, ExternalLink, CircleCheck } from 'lucide-react';
import BottomSheet from '../../components/BottomSheet.jsx';
import { Button } from '../../components/ui.jsx';
import { updateSettings } from '../../data/store.js';
import { toast } from '../../components/Toast.jsx';
import { appBaseUrl, ingestAmountMerchant, ingestText, magicSmsLink, magicWalletLink } from './intake.js';
import { SIM_PRESETS } from './presets.js';

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

function CopyLink({ label, link }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    const ok = await copyText(link);
    setDone(ok);
    toast(ok ? 'Magic Link copied. Paste it into the URL action.' : 'Could not copy. Long-press the link to copy it.', ok);
    setTimeout(() => setDone(false), 2000);
  };
  return (
    <div className="mt-3 rounded-xl bg-grouped p-3">
      <p className="mb-1 text-[13px] text-secondary">{label}</p>
      <p className="mb-2 select-all break-all font-mono text-[13px] text-label">{link}</p>
      <Button variant={done ? 'gray' : 'primary'} onClick={copy} className="w-full">
        {done ? <Check size={18} /> : <Copy size={18} />} {done ? 'Copied' : 'Copy Magic Link'}
      </Button>
    </div>
  );
}

const Step = ({ n, title, children }) => (
  <section className="mb-4 rounded-2xl bg-card p-4">
    <div className="mb-2 flex items-center gap-2.5">
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-[15px] font-semibold text-white">{n}</span>
      <h3 className="text-[19px] font-semibold">{title}</h3>
    </div>
    {children}
  </section>
);

const Li = ({ children }) => <li className="mb-1.5 text-[15px] leading-snug">{children}</li>;
const K = ({ children }) => <b className="font-semibold">{children}</b>;
const V = ({ children }) => <span className="rounded-md bg-accent/15 px-1.5 py-0.5 text-[13px] font-semibold text-accent">{children}</span>;

export function Simulator() {
  const run = (p) => {
    const v = p.make();
    const r = p.kind === 'wallet' ? ingestAmountMerchant({ ...v, source: 'wallet' }) : ingestText(v, 'sms');
    toast(r.message, r.ok);
  };
  const fullTest = () => {
    const sms = SIM_PRESETS[0].make();
    window.location.href = `${magicSmsLink()}${encodeURIComponent(sms)}`;
  };
  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        {SIM_PRESETS.map((p) => (
          <button key={p.id} onClick={() => run(p)} className="flex min-h-[60px] flex-col items-start justify-center rounded-xl bg-grouped px-3 py-2 text-left active:opacity-60">
            <span className="flex items-center gap-1.5 text-[15px] font-semibold">
              {p.kind === 'wallet' ? <Wallet size={15} /> : <MessageSquare size={15} />} {p.label}
            </span>
            <span className="text-[13px] text-secondary">{p.sub}</span>
          </button>
        ))}
      </div>
      <Button variant="tinted" onClick={fullTest} className="mt-3 w-full">
        <LinkIcon size={18} /> Test the real Magic Link
      </Button>
      <p className="mt-2 text-[13px] text-secondary">Each button runs a realistic bank message through the parser, the 5-minute duplicate check and Smart Labels. Check the Inbox afterwards.</p>
    </div>
  );
}

const SAMPLE_SMS = 'FNB :-) R437.85 paid from Cheq a/c..4821 @ Pick n Pay Rosebank.';

/** The two automations, one short screen per step. */
const GUIDES = {
  sms: {
    title: 'Bank SMS',
    icon: MessageSquare,
    color: '#34C759',
    setting: 'autolog_sms',
    link: magicSmsLink,
    test: () => `${magicSmsLink()}${encodeURIComponent(SAMPLE_SMS)}`,
    steps: [
      { title: 'Copy your link', body: <>This tells Shortcuts where to send each bank SMS.</>, copy: true },
      { title: 'Start a new automation', body: <>Open Shortcuts, tap <K>Automation</K> at the bottom, then <K>+</K>.</>, open: true },
      { title: 'Pick your bank', body: <>Tap <K>Message</K>, then <K>Sender</K>, and choose your bank (e.g. FNB). Pick <K>Run Immediately</K>, tap <K>Next</K>, then <K>New Blank Automation</K>.</> },
      { title: 'Add “URL Encode”', body: <>Search for <K>URL Encode</K> and add it. Tap its blue input and choose <V>Shortcut Input</V>.</> },
      { title: 'Add “URL”', body: <>Add <K>URL</K>, long-press the box and tap <K>Paste</K>. Then tap at the very end and pick <V>URL Encoded Text</V>.</>, copy: true },
      { title: 'Add “Open URLs” and finish', body: <>Add <K>Open URLs</K> and tap <K>Done</K>. Then come back here and tap <K>Test</K>.</>, last: true },
    ],
  },
  wallet: {
    title: 'Apple Pay',
    icon: Wallet,
    color: '#FF9500',
    setting: 'autolog_wallet',
    link: magicWalletLink,
    test: () => `${magicWalletLink()}${encodeURIComponent('R52.00 at Vida e Caffe')}`,
    steps: [
      { title: 'Copy your link', body: <>This tells Shortcuts where to send each Apple Pay purchase.</>, copy: true },
      { title: 'Start a new automation', body: <>Open Shortcuts, tap <K>Automation</K> at the bottom, then <K>+</K>.</>, open: true },
      { title: 'Pick your cards', body: <>Tap <K>Transaction</K>, select your cards, pick <K>Run Immediately</K>, tap <K>Next</K>, then <K>New Blank Automation</K>.</> },
      { title: 'Add “Text”', body: <>Add the <K>Text</K> action. In its box pick <V>Shortcut Input</V> → <V>Amount</V>, type the word <K>at</K> with a space on each side, then pick <V>Shortcut Input</V> → <V>Merchant</V>.</>, example: 'R52.00 at Vida e Caffe' },
      { title: 'Add “URL Encode”', body: <>Add <K>URL Encode</K>. It picks up the Text automatically, nothing to change.</> },
      { title: 'Add “URL”', body: <>Add <K>URL</K>, long-press the box and tap <K>Paste</K>. Then tap at the very end and pick <V>URL Encoded Text</V>.</>, copy: true },
      { title: 'Add “Open URLs” and finish', body: <>Add <K>Open URLs</K> and tap <K>Done</K>. Then come back here and tap <K>Test</K>.</>, last: true },
    ],
  },
};

function Guide({ id, done, onBack }) {
  const g = GUIDES[id];
  const [i, setI] = useState(0);
  const step = g.steps[i];
  const copy = async () => {
    const ok = await copyText(g.link());
    toast(ok ? 'Link copied' : 'Could not copy. Long-press the link to copy it.', ok);
    if (ok && i === 0) setI(1);
  };
  const finish = () => {
    updateSettings({ [g.setting]: true });
    toast(`${g.title} auto-logging is on`);
    onBack();
  };
  return (
    <div>
      <button onClick={onBack} className="-ml-1 mb-2 flex min-h-[44px] items-center gap-0.5 px-1 text-[17px] text-accent">
        <ChevronLeft size={22} /> All options
      </button>
      <div className="mb-3 flex items-center gap-3 px-1">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl text-white" style={{ background: g.color }}><g.icon size={22} /></span>
        <div>
          <p className="text-[20px] font-semibold leading-tight">{g.title}</p>
          <p className="text-[13px] text-secondary">Step {i + 1} of {g.steps.length}</p>
        </div>
      </div>
      <div className="mb-3 flex gap-1 px-1" aria-hidden="true">
        {g.steps.map((_, k) => <span key={k} className={`h-1 flex-1 rounded-full ${k <= i ? 'bg-accent' : 'bg-fill/20'}`} />)}
      </div>
      <section className="rounded-2xl bg-card p-4">
        <h3 className="mb-1.5 text-[19px] font-semibold">{step.title}</h3>
        <p className="text-[16px] leading-relaxed">{step.body}</p>
        {step.example && <p className="mt-2 text-[13px] text-secondary">It should read like: <span className="font-mono">{step.example}</span></p>}
        {step.copy && (
          <div className="mt-3">
            <p className="mb-2 select-all break-all rounded-lg bg-grouped p-2 font-mono text-[13px]">{g.link()}</p>
            <Button onClick={copy} variant={i === 0 ? 'primary' : 'tinted'} className="w-full"><Copy size={18} /> Copy link</Button>
          </div>
        )}
        {step.open && (
          <a href="shortcuts://" className="mt-3 flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[17px] font-semibold text-white active:opacity-60">
            <ExternalLink size={18} /> Open Shortcuts
          </a>
        )}
        {step.last && (
          <div className="mt-3 grid gap-2">
            <Button variant="tinted" onClick={() => (window.location.href = g.test())}><LinkIcon size={18} /> Test</Button>
            <Button onClick={finish}><CircleCheck size={18} /> {done ? 'Done' : 'It works, finish'}</Button>
          </div>
        )}
      </section>
      <div className="mt-3 flex gap-2">
        <Button variant="gray" className="flex-1" disabled={i === 0} onClick={() => setI(i - 1)}><ChevronLeft size={18} /> Back</Button>
        {!step.last && <Button variant="gray" className="flex-1" onClick={() => setI(i + 1)}>Next <ChevronRight size={18} /></Button>}
      </div>
      <p className="mt-3 px-1 text-[13px] text-secondary">Tip: switch between Shortcuts and FlowBudget as you go. This screen remembers your step while it stays open.</p>
    </div>
  );
}

function OptionTile({ g, done, onClick, sub }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 rounded-2xl bg-card p-4 text-left active:opacity-70">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white" style={{ background: g.color }}><g.icon size={22} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] font-semibold">{g.title}</span>
        <span className="block text-[13px] text-secondary">{sub}</span>
      </span>
      {done ? (
        <span className="flex items-center gap-1 text-[15px] text-success"><CircleCheck size={18} /> On</span>
      ) : (
        <span className="text-[15px] font-medium text-accent">Set up</span>
      )}
    </button>
  );
}

export default function SetupWizard({ open, onClose, settings = {} }) {
  const [guide, setGuide] = useState(null);
  const standalone = typeof window !== 'undefined' && (window.navigator.standalone || window.matchMedia?.('(display-mode: standalone)').matches);
  const close = () => {
    setGuide(null);
    onClose();
  };
  return (
    <BottomSheet open={open} onClose={close} title="Auto-logging" tall>
      {guide ? (
        <Guide id={guide} done={!!settings[GUIDES[guide].setting]} onBack={() => setGuide(null)} />
      ) : (
        <>
          <p className="mb-4 px-1 text-[15px] text-secondary">
            Log purchases without typing. Uses Apple’s built-in <K>Shortcuts</K> app. Set each one up once, about a minute each.
          </p>
          <div className="mb-5 space-y-2">
            <OptionTile g={GUIDES.sms} done={settings.autolog_sms} onClick={() => setGuide('sms')} sub="Card swipes, online and debit orders, from your bank’s SMS" />
            <OptionTile g={GUIDES.wallet} done={settings.autolog_wallet} onClick={() => setGuide('wallet')} sub="Every tap-to-pay with your iPhone" />
          </div>
          <p className="mb-5 px-1 text-[13px] text-secondary">Set up both? One purchase can send an Apple Pay alert and a bank SMS. FlowBudget merges them when the amount matches within 5 minutes.</p>

          <section className="mb-4 rounded-2xl bg-card p-4">
            <h3 className="mb-1.5 text-[17px] font-semibold">Home Screen icon</h3>
            {standalone ? (
              <p className="text-[15px] leading-snug">
                This icon was added with <K>Open as Web App</K> on, so it won’t see auto-logged purchases. Delete it, open the address below in Safari, and add it again with that switch <K>off</K>.
              </p>
            ) : (
              <p className="text-[15px] leading-snug">
                In Safari tap <K>Share</K> <Share size={15} className="inline -mt-1 text-accent" /> → <K>Add to Home Screen</K> <SquarePlus size={15} className="inline -mt-1" />, switch <K>Open as Web App</K> <K>off</K>, then <K>Add</K>. That way the icon shows everything Shortcuts logs.
              </p>
            )}
          </section>

          <details className="mb-4 rounded-2xl bg-card p-4 [&_summary::-webkit-details-marker]:hidden">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2">
              <span className="text-[17px] font-semibold">Try it with sample messages</span>
              <ChevronDown size={20} className="shrink-0 text-secondary" />
            </summary>
            <div className="mt-3"><Simulator /></div>
          </details>

          <p className="px-1 pb-2 text-[13px] text-secondary">
            <ClipboardPaste size={13} className="inline -mt-0.5" /> No Shortcuts? Copy a bank SMS and tap <K>Paste SMS</K> in the Inbox. <Zap size={13} className="inline -mt-0.5" /> App address: <span className="break-all">{appBaseUrl()}</span>
          </p>
        </>
      )}
    </BottomSheet>
  );
}
