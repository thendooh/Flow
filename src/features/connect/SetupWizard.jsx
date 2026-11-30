import { useState } from 'react';
import { Share, SquarePlus, Copy, Check, MessageSquare, Wallet, Zap, Link as LinkIcon, ClipboardPaste, ChevronDown } from 'lucide-react';
import BottomSheet from '../../components/BottomSheet.jsx';
import { Button } from '../../components/ui.jsx';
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

export default function SetupWizard({ open, onClose }) {
  const standalone = typeof window !== 'undefined' && (window.navigator.standalone || window.matchMedia?.('(display-mode: standalone)').matches);
  return (
    <BottomSheet open={open} onClose={onClose} title="Set up auto-logging" tall>
      <p className="mb-4 px-1 text-[15px] text-secondary">
        One-time setup, about 2 minutes. Uses only Safari and Apple’s built-in <K>Shortcuts</K> app. Everything stays on this phone.
      </p>

      <Step n={1} title="Add to your Home Screen">
        {standalone ? (
          <div className="rounded-xl bg-warn/15 p-3 text-[15px] leading-snug">
            <p className="font-semibold">Re-add this icon with one switch off</p>
            <p className="mt-1 text-[13px] text-secondary">
              This icon was added with <K>Open as Web App</K> on, so it keeps its own separate storage and auto-logged purchases won’t show up here.
              Delete this icon, open the app address below in Safari, and add it again with <K>Open as Web App</K> switched <K>off</K>.
            </p>
          </div>
        ) : (
          <ol className="list-decimal pl-5">
            <Li>In <K>Safari</K>, tap <K>Share</K> <Share size={15} className="inline -mt-1 text-accent" />.</Li>
            <Li>Tap <K>Add to Home Screen</K> <SquarePlus size={15} className="inline -mt-1" />.</Li>
            <Li>Switch <K>Open as Web App</K> <K>off</K>, then tap <K>Add</K>.</Li>
          </ol>
        )}
        <p className="mt-2 text-[13px] text-secondary">Why off? Auto-logged purchases arrive through Safari. With the switch off, the icon opens that same Safari copy, so you see everything in one place.</p>
      </Step>

      <Step n={2} title="Auto-log your bank SMS">
        <CopyLink label="Step A: copy your Magic Link" link={magicSmsLink()} />
        <ol className="mt-3 list-decimal pl-5">
          <Li>Open <K>Shortcuts</K> → <K>Automation</K> → <K>+</K> → <K>Message</K>.</Li>
          <Li>Tap <K>Sender</K>, pick your bank, choose <K>Run Immediately</K> → <K>Next</K> → <K>New Blank Automation</K>.</Li>
          <Li>Add <K>URL Encode</K>. Tap its blue input and pick <V>Shortcut Input</V>.</Li>
          <Li>Add <K>URL</K>. Paste your Magic Link, then tap right after <code>sms=</code> and pick <V>URL Encoded Text</V>.</Li>
          <Li>Add <K>Open URLs</K>, then tap <K>Done</K>.</Li>
        </ol>
        <p className="mt-2 text-[13px] text-secondary">Now every purchase SMS from your bank opens FlowBudget and logs itself. Repeat for each bank you use.</p>
      </Step>

      <Step n={3} title="Test it">
        <Simulator />
      </Step>

      <details className="mb-4 rounded-2xl bg-card p-4 [&_summary::-webkit-details-marker]:hidden">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2">
          <span>
            <span className="block text-[17px] font-semibold">Extras</span>
            <span className="block text-[13px] text-secondary">Apple Pay auto-log, and logging without Shortcuts</span>
          </span>
          <ChevronDown size={20} className="shrink-0 text-secondary" />
        </summary>
        <div className="mt-3">
          <p className="mb-2 text-[15px] font-semibold"><Wallet size={16} className="inline -mt-1 text-[#FF9500]" /> Apple Pay (only if your bank sends no SMS)</p>
          <ol className="list-decimal pl-5">
            <Li><K>Automation</K> → <K>+</K> → <K>Transaction</K>, pick your cards, <K>Run Immediately</K> → <K>Next</K> → <K>New Blank Automation</K>.</Li>
            <Li>Add <K>URL Encode</K> with <V>Shortcut Input</V> → <V>Merchant</V>.</Li>
            <Li>Add <K>URL</K>: paste the link below, after <code>amount=</code> pick <V>Shortcut Input</V> → <V>Amount</V>, type <code>&amp;merchant=</code>, then pick <V>URL Encoded Text</V>.</Li>
            <Li>Add <K>Open URLs</K> → <K>Done</K>.</Li>
          </ol>
          <CopyLink label="Apple Pay Magic Link" link={magicWalletLink()} />
          <p className="mt-2 text-[13px] text-secondary">Got both the Apple Pay alert and the bank SMS? FlowBudget merges them when the amount matches within 5 minutes.</p>

          <p className="mb-2 mt-5 text-[15px] font-semibold"><ClipboardPaste size={16} className="inline -mt-1 text-accent" /> Without Shortcuts</p>
          <p className="text-[15px] leading-snug">Long-press a bank SMS → <K>Copy</K>, open FlowBudget and tap <K>Paste SMS</K>. For cash, tap <K>Add cash</K>.</p>
        </div>
      </details>

      <p className="px-1 pb-2 text-[13px] text-secondary">
        <Zap size={13} className="inline -mt-0.5" /> App address: <span className="break-all">{appBaseUrl()}</span>
      </p>
    </BottomSheet>
  );
}
