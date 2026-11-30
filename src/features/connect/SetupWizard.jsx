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
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-[15px] font-bold text-white">{n}</span>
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
    <BottomSheet open={open} onClose={onClose} title="How to use FlowBudget" tall>
      <p className="mb-4 px-1 text-[15px] text-secondary">
        Nothing to set up and no extra apps. Everything stays on this phone.
      </p>

      <Step n={1} title="Install on your Home Screen">
        {standalone ? (
          <p className="flex items-center gap-2 text-[15px] text-success"><Check size={18} /> Done, you opened FlowBudget from your Home Screen.</p>
        ) : (
          <ol className="list-decimal pl-5">
            <Li>Open this page in <K>Safari</K>.</Li>
            <Li>Tap <K>Share</K> <Share size={15} className="inline -mt-1 text-accent" /> at the bottom of the screen.</Li>
            <Li>Scroll down and tap <K>Add to Home Screen</K> <SquarePlus size={15} className="inline -mt-1" />.</Li>
            <Li>Keep <K>Open as Web App</K> switched on, then tap <K>Add</K>.</Li>
            <Li>Open FlowBudget from the new icon.</Li>
          </ol>
        )}
      </Step>

      <Step n={2} title="Log a purchase in 2 taps">
        <ol className="list-decimal pl-5">
          <Li>When your bank SMS arrives, long-press it in <K>Messages</K> and tap <K>Copy</K>.</Li>
          <Li>Open FlowBudget and tap <K>Paste SMS</K> in the Inbox. Amount, shop and category are filled in for you.</Li>
          <Li>Paid cash, or no SMS? Tap <K>Add cash</K> and type the amount.</Li>
        </ol>
        <p className="mt-2 text-[13px] text-secondary">Tip: paste right after you pay. If iPhone asks “Allow Paste?”, tap <K>Allow Paste</K>.</p>
      </Step>

      <Step n={3} title="Try it now">
        <Simulator />
      </Step>

      <details className="mb-4 rounded-2xl bg-card p-4 [&_summary::-webkit-details-marker]:hidden">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2">
          <span>
            <span className="block text-[17px] font-semibold">Optional: automatic logging</span>
            <span className="block text-[13px] text-secondary">Advanced. Uses Apple’s built-in Shortcuts app. Skip this if you prefer Paste.</span>
          </span>
          <ChevronDown size={20} className="shrink-0 text-secondary" />
        </summary>
        <div className="mt-3">
        <p className="mb-2 text-[15px] font-semibold"><MessageSquare size={16} className="inline -mt-1 text-success" /> A. Bank SMS</p>
        <ol className="list-decimal pl-5">
          <Li>Open <K>Shortcuts</K> → <K>Automation</K> tab → <K>+</K> (New Automation).</Li>
          <Li>Choose <K>Message</K>. Tap <K>Sender</K> and pick your bank (e.g. FNB, Capitec). Set <K>Run Immediately</K>, then <K>Next</K> → <K>New Blank Automation</K>.</Li>
          <Li>Add the action <K>URL Encode</K>. Tap its input and choose <V>Shortcut Input</V> → <V>Content</V>.</Li>
          <Li>Add the action <K>URL</K>. Paste the Magic Link below, then right after <code>sms=</code> insert the variable <V>URL Encoded Text</V>.</Li>
          <Li>Add the action <K>Open URLs</K>. Tap <K>Done</K>.</Li>
        </ol>
        <CopyLink label="Bank SMS Magic Link" link={magicSmsLink()} />

        <p className="mb-2 mt-5 text-[15px] font-semibold"><Wallet size={16} className="inline -mt-1 text-[#FF9500]" /> B. Apple Pay (Wallet)</p>
        <ol className="list-decimal pl-5">
          <Li>In <K>Automation</K> tap <K>+</K> → <K>Transaction</K>. Pick your cards, set <K>Run Immediately</K> → <K>Next</K> → <K>New Blank Automation</K>.</Li>
          <Li>Add <K>URL Encode</K> with input <V>Shortcut Input</V> → <V>Merchant</V>.</Li>
          <Li>Add <K>URL</K>. Paste the link below, insert <V>Shortcut Input</V> → <V>Amount</V> after <code>amount=</code>, then type <code>&amp;merchant=</code> and insert <V>URL Encoded Text</V>.</Li>
          <Li>Add <K>Open URLs</K>. Tap <K>Done</K>.</Li>
        </ol>
        <CopyLink label="Apple Pay Magic Link" link={magicWalletLink()} />
        <p className="mt-2 text-[13px] text-secondary">Paid with Apple Pay and got the bank SMS too? FlowBudget merges them when the amount matches within 5 minutes.</p>

        <div className="mt-4 rounded-xl bg-warn/15 p-3">
          <p className="text-[15px] font-semibold">Using the Home Screen icon? Read this</p>
          <p className="mt-1 text-[13px] leading-snug text-secondary">
            iPhone opens Magic Links in <K>Safari</K>, and Home Screen web apps keep their own separate storage. So links log into the Safari copy of FlowBudget.
            If you use the Home Screen icon, set up option C instead (or simply keep FlowBudget open as a Safari tab and use A and B).
          </p>
        </div>
        <p className="mb-2 mt-4 text-[15px] font-semibold"><ClipboardPaste size={16} className="inline -mt-1 text-accent" /> C. Clipboard mode (works with the Home Screen app)</p>
        <ol className="list-decimal pl-5">
          <Li>Create the same <K>Message</K> automation as in A (Run Immediately).</Li>
          <Li>Add only the action <K>Copy to Clipboard</K> with <V>Shortcut Input</V> → <V>Content</V>.</Li>
          <Li>Optional: add <K>Show Notification</K> saying “Bank SMS copied”.</Li>
          <Li>Later, open FlowBudget and tap <K>Paste</K> in the Inbox. One tap logs it.</Li>
        </ol>
        </div>
      </details>

      <p className="px-1 pb-2 text-[13px] text-secondary">
        <Zap size={13} className="inline -mt-0.5" /> App address: <span className="break-all">{appBaseUrl()}</span>
      </p>
    </BottomSheet>
  );
}
