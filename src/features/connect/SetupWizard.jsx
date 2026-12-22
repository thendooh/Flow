import { useEffect, useRef, useState } from 'react';
import {
  Share, SquarePlus, Copy, Check, MessageSquare, Wallet, Zap, Link as LinkIcon,
  ClipboardPaste, ChevronDown, ChevronLeft, ChevronRight, ExternalLink, CircleCheck,
  Mail, Mic, ScanText, FileSpreadsheet, FileText, ShieldCheck,
} from 'lucide-react';
import BottomSheet from '../../components/BottomSheet.jsx';
import StatementImportSheet from '../../components/StatementImportSheet.jsx';
import { Button } from '../../components/ui.jsx';
import { updateSettings } from '../../data/store.js';
import { toast } from '../../components/Toast.jsx';
import { SAMPLE_SA_PDF_LINES } from '../../parser/statementParser.js';
import {
  appBaseUrl,
  ingestEmail,
  ingestOcr,
  ingestPay,
  ingestQuick,
  ingestText,
  magicEmailLink,
  magicOcrLink,
  magicQuickLink,
  magicSmsLink,
  magicStatementLink,
  magicWalletLink,
} from './intake.js';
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

const K = ({ children }) => <b className="font-semibold">{children}</b>;
const Tok = ({ children }) => <span className="mx-0.5 inline-block rounded-md bg-accent/15 px-1.5 py-0.5 text-[13px] font-medium text-accent">{children}</span>;

function presetIcon(kind) {
  if (kind === 'pay') return <Wallet size={15} />;
  if (kind === 'email') return <Mail size={15} />;
  if (kind === 'ocr') return <ScanText size={15} />;
  if (kind === 'quick') return <Mic size={15} />;
  return <MessageSquare size={15} />;
}

export function Simulator() {
  const run = (p) => {
    const v = p.make();
    let r;
    if (p.kind === 'pay') r = ingestPay(v);
    else if (p.kind === 'email') r = ingestEmail(v);
    else if (p.kind === 'ocr') r = ingestOcr(v);
    else if (p.kind === 'quick') r = ingestQuick(v);
    else r = ingestText(v, 'sms');
    toast(r.message, r.ok);
  };
  const fullTest = () => {
    const email = SIM_PRESETS.find((p) => p.id === 'ubereats_email').make();
    window.location.hash = `email=${encodeURIComponent(email)}`;
  };
  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        {SIM_PRESETS.map((p) => (
          <button key={p.id} onClick={() => run(p)} className="flex min-h-[60px] flex-col items-start justify-center rounded-xl bg-grouped px-3 py-2 text-left active:opacity-60">
            <span className="flex items-center gap-1.5 text-[14px] font-semibold">
              {presetIcon(p.kind)} <span className="truncate">{p.label}</span>
            </span>
            <span className="text-[12px] text-secondary">{p.sub}</span>
          </button>
        ))}
      </div>
      <Button variant="tinted" onClick={fullTest} className="mt-3 w-full">
        <LinkIcon size={18} /> Test private #email= Magic Link
      </Button>
      <p className="mt-2 text-[13px] text-secondary">
        Each button runs a realistic South African message through the parser, duplicate check, and Smart Labels. Check the Inbox afterwards.
      </p>
    </div>
  );
}

const SAMPLE_SMS = 'FNB :-) R437.85 paid from Cheq a/c..4821 @ Pick n Pay Rosebank.';
const SAMPLE_EMAIL = 'Subject: Standard Bank MyUpdates - Purchase alert\nFrom: MyUpdates <alerts@standardbank.co.za>\nPurchase of R312.40 at Woolworths Food on card ending 4821. Available balance: R6,480.20';
const SAMPLE_OCR = '09:41\n5G\n88%\nStandard Bank  now\nVirtual card purchase of R420.00 at Takealot on card ending 1234.';

function ActionBlock({ n, name, color, children }) {
  return (
    <div className="flex gap-3 rounded-xl bg-grouped p-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[13px] font-semibold text-white" style={{ background: color }}>{n}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold">{name}</p>
        <p className="mt-0.5 break-all text-[15px] leading-relaxed">{children}</p>
      </div>
    </div>
  );
}

const shortLink = (l) => l.replace(/^https?:\/\//, '');

const Taps = ({ start = 1, children }) => (
  <ol className="space-y-2.5" start={start}>
    {children}
  </ol>
);
function T({ n, children }) {
  return (
    <li className="flex gap-2.5 text-[16px] leading-snug">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/10 text-[13px] font-semibold text-accent">{n}</span>
      <span className="min-w-0 flex-1">{children}</span>
    </li>
  );
}
const Note = ({ children, warn }) => (
  <div className={`mt-3 rounded-xl p-3 text-[14px] leading-snug ${warn ? 'bg-warn/15' : 'bg-grouped'}`}>{children}</div>
);
const SearchAdd = ({ name }) => (
  <>Tap the <K>Search</K> bar at the bottom of the screen, type <K>{name}</K>, then tap <K>{name}</K> in the results.</>
);

const WRONG_PLACE = (
  <Note warn>
    <b>Don’t search for “Wallet”.</b> That only finds Wallet app actions like <i>Open Card</i>. The purchase trigger lives under the blue <K>Automation</K> chip.
  </Note>
);

const startAutomationScreen = (trigger, { warnWallet = false } = {}) => ({
  title: 'Create the automation',
  body: () => (
    <>
      <Taps>
        <T n={1}>Tap <K>Open Shortcuts</K> below.</T>
        <T n={2}>On the <K>Library</K> screen, tap <K>Automation</K>.</T>
        <T n={3}>Tap the round <K>+</K> at the bottom of the screen.</T>
        <T n={4}>When it asks “What do you want your shortcut to do?”, tap <K>✕</K> to close that box.</T>
        <T n={5}>In the panel at the bottom, tap the blue <K>Automation</K> chip (next to <i>Scripting</i>). Don’t use the search bar for this.</T>
        {trigger}
      </Taps>
      <a href="shortcuts://" className="mt-4 flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[17px] font-semibold text-white active:opacity-60">
        <ExternalLink size={18} /> Open Shortcuts
      </a>
      {warnWallet && WRONG_PLACE}
    </>
  ),
});

const urlScreen = (n, prev, prefix, { warnEmptyTrigger = false } = {}) => ({
  title: 'Add “URL” and “Open URLs”',
  body: ({ copy, link }) => (
    <>
      <Taps>
        <T n={n}><SearchAdd name="URL" /> Pick the one called just <K>URL</K>.</T>
        <T n={n + 1}>Come back to FlowBudget and tap <K>Copy link</K> below.</T>
        <T n={n + 2}>In Shortcuts, tap inside the URL box, tap again and choose <K>Paste</K>. There must be no space or empty line after <K>{prefix}</K>.</T>
        <T n={n + 3}>Keep the cursor at the very end. In the row of blue buttons above the keyboard, tap <Tok>{prev}</Tok>.</T>
        <T n={n + 4}><SearchAdd name="Open URLs" /></T>
        <T n={n + 5}>Tap <K>Done</K> in the top-right corner.</T>
        <Note warn>
          <b>It must be one link.</b> If <Tok>{prev}</Tok> lands in its own slot (an empty gap between it and the link), delete that slot and add it again right after <K>{prefix}</K> in the same box. Otherwise Shortcuts says <i>Invalid URL</i>.
        </Note>
        {warnEmptyTrigger && (
          <Note warn>
            <b>Don’t test it with the ▶ button.</b> Nothing was bought, so Amount and Merchant are empty and Shortcuts says <i>Invalid URL</i>. Test with a real tap instead.
          </Note>
        )}
      </Taps>
      <Button onClick={copy} className="mt-4 w-full"><Copy size={18} /> Copy link</Button>
      <p className="mt-2 break-all font-mono text-[13px] text-secondary">{link}</p>
    </>
  ),
});

const checkScreen = (blocks) => ({
  title: 'Check it looks like this',
  body: ({ link }) => (
    <>
      <p className="mb-3 text-[16px] leading-relaxed">Your automation should now show these blocks, top to bottom. Blue words are variables.</p>
      <div className="space-y-2">
        {blocks(link).map((a, k) => (
          <ActionBlock key={a.name + k} n={k + 1} name={a.name} color={a.color}>{a.body}</ActionBlock>
        ))}
      </div>
      <Note>Something off? Tap a block in Shortcuts to fix it, or tap the <K>✕</K> on it to remove it and add it again.</Note>
    </>
  ),
});

const GUIDES = {
  wallet: {
    title: 'Apple Pay',
    icon: Wallet,
    color: '#FF9500',
    setting: 'autolog_wallet',
    prefix: '#pay=',
    intro: 'Sends each Apple Pay tap (Amount and Merchant) privately to FlowBudget. Your older ?pay= automation keeps working too.',
    realTest: 'pay for something small with Apple Pay to try it for real.',
    link: magicWalletLink,
    testHash: () => `pay=${encodeURIComponent('R\u00a052,00 at Vida e Caffe')}`,
    screens: [
      startAutomationScreen(
        <>
          <T n={6}>Tap <K>When Any Card is tapped</K>. It becomes the first block and covers all your cards, so you only need this once.</T>
          <Note>If your iPhone asks how it should run, choose <K>Run Immediately</K>. If it doesn’t ask, check the <K>⚙︎</K> button at the top right. It’s fine if you can’t find it, you’ll just get a small notification each time.</Note>
        </>,
        { warnWallet: true }
      ),
      {
        title: 'Add “Text” with Amount and Merchant',
        body: () => (
          <>
            <Taps start={7}>
              <T n={7}><SearchAdd name="Text" /> An empty Text block appears.</T>
              <T n={8}>Tap <K>inside</K> the empty box. The keyboard opens with a row of blue buttons just above it.</T>
              <T n={9}>In that row, tap the blue word for the card tap (usually <Tok>Shortcut Input</Tok>, sometimes <Tok>Transaction</Tok>). A blue bubble appears in the box.</T>
              <T n={10}>Now tap that <K>blue bubble</K>. A list pops up. Choose <Tok>Amount</Tok>.</T>
              <T n={11}>Tap just to the right of the bubble and type a space, <K>at</K>, and another space.</T>
              <T n={12}>Tap that same blue word in the row above the keyboard again, tap the new bubble, and choose <Tok>Merchant</Tok>.</T>
            </Taps>
            <Note>
              The box should now read: <Tok>Amount</Tok> at <Tok>Merchant</Tok>
              <br />
              Can’t see the blue row? Scroll it sideways, or tap the <K>✦</K> / variable icon above the keyboard.
            </Note>
          </>
        ),
      },
      {
        title: 'Add “URL Encode”',
        body: () => (
          <Taps start={13}>
            <T n={13}><SearchAdd name="URL Encode" /></T>
            <T n={14}>Check the block says <i>URL Encode</i> <Tok>Text</Tok>. If it shows something else, tap that blue word and choose <Tok>Text</Tok>.</T>
          </Taps>
        ),
      },
      urlScreen(15, 'URL Encoded Text', '#pay=', { warnEmptyTrigger: true }),
      checkScreen((link) => [
        { name: 'Text', color: '#FFCC00', body: <><Tok>Amount</Tok> at <Tok>Merchant</Tok></> },
        { name: 'URL Encode', color: '#8E8E93', body: <>Encode <Tok>Text</Tok></> },
        { name: 'URL', color: '#007AFF', body: <>{shortLink(link)}<Tok>URL Encoded Text</Tok></> },
        { name: 'Open URLs', color: '#007AFF', body: <>Open <Tok>URL</Tok></> },
      ]),
    ],
  },
  email: {
    title: 'Email & Receipts',
    icon: Mail,
    color: '#007AFF',
    setting: 'autolog_email',
    prefix: '#email=',
    intro: 'Catches bank email alerts (MyUpdates, inContact, etc.) plus digital receipts from Uber Eats, Takealot, Checkers Sixty60, Apple, Netflix, and Spotify.',
    realTest: 'wait for your next receipt or bank alert email. It will auto-extract the final total.',
    link: magicEmailLink,
    testHash: () => `email=${encodeURIComponent(SAMPLE_EMAIL)}`,
    screens: [
      startAutomationScreen(
        <>
          <T n={6}>Tap the <K>Email</K> trigger (label may vary slightly across iOS versions, e.g. “When I get an email…”).</T>
          <T n={7}>Filter by Sender (e.g. your bank, <K>uber.com</K>, <K>takealot.com</K>) or Subject words like <K>receipt</K> / <K>purchase</K> / <K>invoice</K>.</T>
          <Note>If your iPhone asks how it should run, choose <K>Run Immediately</K>. If you use multiple senders, create one rule per sender or use Subject contains <i>receipt</i>.</Note>
        </>
      ),
      {
        title: 'Add “URL Encode”',
        body: () => (
          <Taps start={8}>
            <T n={8}><SearchAdd name="URL Encode" /></T>
            <T n={9}>Tap the faded blue input word (such as <Tok>Text</Tok> or <Tok>Email</Tok>) and choose <Tok>Shortcut Input</Tok>.</T>
            <T n={10}>Optionally tap <Tok>Shortcut Input</Tok> and pick <K>Content</K> if your iOS version shows email fields.</T>
          </Taps>
        ),
      },
      urlScreen(11, 'URL Encoded Text', '#email='),
      checkScreen((link) => [
        { name: 'URL Encode', color: '#8E8E93', body: <>Encode <Tok>Shortcut Input</Tok></> },
        { name: 'URL', color: '#007AFF', body: <>{shortLink(link)}<Tok>URL Encoded Text</Tok></> },
        { name: 'Open URLs', color: '#007AFF', body: <>Open <Tok>URL</Tok></> },
      ]),
    ],
  },
  sms: {
    title: 'Bank SMS',
    icon: MessageSquare,
    color: '#34C759',
    setting: 'autolog_sms',
    prefix: '#sms=',
    intro: 'Sends each bank SMS privately to FlowBudget. OTPs, deposits, balance alerts, and promo texts are filtered out automatically.',
    realTest: 'wait for your next bank SMS to confirm it logs automatically.',
    link: magicSmsLink,
    testHash: () => `sms=${encodeURIComponent(SAMPLE_SMS)}`,
    screens: [
      startAutomationScreen(
        <>
          <T n={6}>Tap the <K>Message</K> trigger (e.g. “When I get a message…”). It becomes the first block.</T>
          <T n={7}>In that block, tap the sender and choose your bank’s SMS sender (e.g. FNB, Capitec, StdBank). Exact labels vary slightly by iOS version.</T>
          <Note>If your iPhone asks how it should run, choose <K>Run Immediately</K>. If it doesn’t ask, check the <K>⚙︎</K> button at the top right.</Note>
        </>
      ),
      {
        title: 'Add “URL Encode”',
        body: () => (
          <Taps start={8}>
            <T n={8}><SearchAdd name="URL Encode" /></T>
            <T n={9}>In the new block, tap the faded blue word (it may say <Tok>Text</Tok> or <Tok>Message</Tok>).</T>
            <T n={10}>From the list that pops up, choose <Tok>Shortcut Input</Tok>. The block now reads <i>URL Encode Shortcut Input</i>.</T>
          </Taps>
        ),
      },
      urlScreen(11, 'URL Encoded Text', '#sms='),
      checkScreen((link) => [
        { name: 'URL Encode', color: '#8E8E93', body: <>Encode <Tok>Shortcut Input</Tok></> },
        { name: 'URL', color: '#007AFF', body: <>{shortLink(link)}<Tok>URL Encoded Text</Tok></> },
        { name: 'Open URLs', color: '#007AFF', body: <>Open <Tok>URL</Tok></> },
      ]),
    ],
  },
  quick: {
    title: 'Siri & Lock Screen',
    icon: Mic,
    color: '#AF52DE',
    setting: 'autolog_quick',
    prefix: '#quick=',
    intro: 'Say “Hey Siri, Log Expense” (or tap a Lock Screen / Control Center button), type or speak “R185 Uber Eats” or “45 coffee cash”, and it logs straight in.',
    realTest: 'run your new shortcut once with a phrase like “R65 Vida e Caffe cash”.',
    link: magicQuickLink,
    testHash: () => `quick=${encodeURIComponent('R65 Vida e Caffe cash')}`,
    screens: [
      {
        title: 'Create a normal shortcut',
        body: () => (
          <>
            <Taps>
              <T n={1}>Tap <K>Open Shortcuts</K> below and go to <K>All Shortcuts</K>.</T>
              <T n={2}>Tap <K>+</K> to create a new shortcut and name it <K>Log Expense</K> (that becomes your Siri phrase).</T>
              <T n={3}><SearchAdd name="Ask for Input" /> Keep the type set to <K>Text</K>, prompt: <i>What did you spend?</i></T>
            </Taps>
            <a href="shortcuts://" className="mt-4 flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[17px] font-semibold text-white active:opacity-60">
              <ExternalLink size={18} /> Open Shortcuts
            </a>
          </>
        ),
      },
      {
        title: 'Add “URL Encode”',
        body: () => (
          <Taps start={4}>
            <T n={4}><SearchAdd name="URL Encode" /></T>
            <T n={5}>Check the block reads <i>URL Encode</i> <Tok>Provided Input</Tok>. If not, tap the blue word and choose <Tok>Provided Input</Tok>.</T>
          </Taps>
        ),
      },
      urlScreen(6, 'URL Encoded Text', '#quick='),
      checkScreen((link) => [
        { name: 'Ask for Input', color: '#8E8E93', body: <>Text: “What did you spend?”</> },
        { name: 'URL Encode', color: '#8E8E93', body: <>Encode <Tok>Provided Input</Tok></> },
        { name: 'URL', color: '#007AFF', body: <>{shortLink(link)}<Tok>URL Encoded Text</Tok></> },
        { name: 'Open URLs', color: '#007AFF', body: <>Open <Tok>URL</Tok></> },
      ]),
    ],
  },
  ocr: {
    title: 'Screenshot OCR',
    icon: ScanText,
    color: '#5856D6',
    setting: 'autolog_ocr',
    prefix: '#ocr=',
    intro: 'Share any bank app notification screenshot or receipt photo from Photos or the screenshot preview. iOS extracts the text on-device and sends it privately to FlowBudget.',
    realTest: 'share a screenshot of a bank notification or receipt to your new shortcut.',
    link: magicOcrLink,
    testHash: () => `ocr=${encodeURIComponent(SAMPLE_OCR)}`,
    screens: [
      {
        title: 'Create a Share Sheet shortcut',
        body: () => (
          <>
            <Taps>
              <T n={1}>Tap <K>Open Shortcuts</K> below and create a new shortcut named <K>Send to FlowBudget</K>.</T>
              <T n={2}>Open the shortcut’s <K>ⓘ</K> info sheet (or settings) and turn on <K>Show in Share Sheet</K>. Set accepted types to <K>Images</K>.</T>
              <T n={3}><SearchAdd name="Extract Text from Image" /> Set its input to <Tok>Shortcut Input</Tok>.</T>
            </Taps>
            <a href="shortcuts://" className="mt-4 flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[17px] font-semibold text-white active:opacity-60">
              <ExternalLink size={18} /> Open Shortcuts
            </a>
          </>
        ),
      },
      {
        title: 'Add “URL Encode”',
        body: () => (
          <Taps start={4}>
            <T n={4}><SearchAdd name="URL Encode" /></T>
            <T n={5}>Check it reads <i>URL Encode</i> <Tok>Text from Image</Tok>.</T>
          </Taps>
        ),
      },
      urlScreen(6, 'URL Encoded Text', '#ocr='),
      checkScreen((link) => [
        { name: 'Extract Text from Image', color: '#5856D6', body: <>From <Tok>Shortcut Input</Tok></> },
        { name: 'URL Encode', color: '#8E8E93', body: <>Encode <Tok>Text from Image</Tok></> },
        { name: 'URL', color: '#007AFF', body: <>{shortLink(link)}<Tok>URL Encoded Text</Tok></> },
        { name: 'Open URLs', color: '#007AFF', body: <>Open <Tok>URL</Tok></> },
      ]),
    ],
  },
  statement: {
    title: 'Share PDF Statement',
    icon: FileText,
    color: '#00C7BE',
    setting: 'autolog_statement',
    prefix: '#statement=',
    intro: 'Share any bank statement PDF straight from Mail, Files, WhatsApp, or your banking app. iPhone uses its built-in PDF reader (PDFKit) to pull out the text and sends it privately to FlowBudget — great for password-protected or complex PDFs too.',
    realTest: 'open a statement PDF in Files or Mail, tap Share, and pick your new shortcut.',
    link: magicStatementLink,
    testHash: () => `statement=${encodeURIComponent(SAMPLE_SA_PDF_LINES.join('\n'))}`,
    screens: [
      {
        title: 'Create a PDF Share Sheet shortcut',
        body: () => (
          <>
            <Taps>
              <T n={1}>Tap <K>Open Shortcuts</K> below and create a new shortcut named <K>Import Statement</K>.</T>
              <T n={2}>Open the shortcut’s <K>ⓘ</K> info sheet (or settings) and turn on <K>Show in Share Sheet</K>. Set accepted types to <K>PDFs</K>.</T>
              <T n={3}><SearchAdd name="Get Text from PDF" /> Set its input to <Tok>Shortcut Input</Tok>.</T>
            </Taps>
            <Note>Labels can vary slightly by iOS version (e.g. <i>Get Text from PDF</i> or <i>Make Rich Text from PDF</i>). If your PDF is locked with a password, open it in Files first, enter the password, then tap Share.</Note>
            <a href="shortcuts://" className="mt-4 flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[17px] font-semibold text-white active:opacity-60">
              <ExternalLink size={18} /> Open Shortcuts
            </a>
          </>
        ),
      },
      {
        title: 'Add “URL Encode”',
        body: () => (
          <Taps start={4}>
            <T n={4}><SearchAdd name="URL Encode" /></T>
            <T n={5}>Check it reads <i>URL Encode</i> <Tok>Text from PDF</Tok> (or <Tok>Text</Tok>).</T>
          </Taps>
        ),
      },
      urlScreen(6, 'URL Encoded Text', '#statement='),
      checkScreen((link) => [
        { name: 'Get Text from PDF', color: '#00C7BE', body: <>From <Tok>Shortcut Input</Tok></> },
        { name: 'URL Encode', color: '#8E8E93', body: <>Encode <Tok>Text from PDF</Tok></> },
        { name: 'URL', color: '#007AFF', body: <>{shortLink(link)}<Tok>URL Encoded Text</Tok></> },
        { name: 'Open URLs', color: '#007AFF', body: <>Open <Tok>URL</Tok></> },
      ]),
    ],
  },
};

function Guide({ id, done, onBack, onClose }) {
  const g = GUIDES[id];
  const titles = ['Copy your link', ...g.screens.map((x) => x.title), 'Test it'];
  const [i, setI] = useState(0);
  const last = i === titles.length - 1;
  const copy = async () => {
    const ok = await copyText(g.link());
    toast(ok ? 'Private link copied' : 'Could not copy. Long-press the link to copy it.', ok);
    if (ok && i === 0) setI(1);
  };
  const runTest = () => {
    window.location.hash = g.testHash();
    onClose?.();
  };
  const finish = () => {
    updateSettings({ [g.setting]: true });
    toast(`${g.title} auto-logging is on`);
    onBack();
  };
  const screen = i > 0 && !last ? g.screens[i - 1] : null;
  const top = useRef(null);
  useEffect(() => {
    top.current?.closest('.overflow-y-auto')?.scrollTo({ top: 0 });
  }, [i]);
  return (
    <div ref={top}>
      <button onClick={onBack} className="-ml-1 mb-2 flex min-h-[44px] items-center gap-0.5 px-1 text-[17px] text-accent">
        <ChevronLeft size={22} /> All options
      </button>
      <div className="mb-3 flex items-center gap-3 px-1">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl text-white" style={{ background: g.color }}><g.icon size={22} /></span>
        <div>
          <p className="text-[20px] font-semibold leading-tight">{g.title}</p>
          <p className="text-[13px] text-secondary">Step {i + 1} of {titles.length}</p>
        </div>
      </div>
      <div className="mb-3 flex gap-1 px-1" aria-hidden="true">
        {titles.map((_, k) => <span key={k} className={`h-1 flex-1 rounded-full ${k <= i ? 'bg-accent' : 'bg-fill/20'}`} />)}
      </div>
      <section className="rounded-2xl bg-card p-4">
        <h3 className="mb-3 text-[19px] font-semibold">{titles[i]}</h3>
        {i === 0 && (
          <>
            <p className="text-[16px] leading-relaxed">{g.intro}</p>
            <p className="my-3 select-all break-all rounded-lg bg-grouped p-2 font-mono text-[13px]">{g.link()}</p>
            <Button onClick={copy} className="w-full"><Copy size={18} /> Copy private link and start</Button>
          </>
        )}
        {screen && screen.body({ copy, link: g.link() })}
        {last && (
          <>
            <Taps>
              <T n="✓">Tap <K>Test</K> below to fire a real <K>{g.prefix}</K> link. A sample purchase should appear in your Inbox.</T>
              <T n="✓">Then {g.realTest}</T>
            </Taps>
            <div className="mt-4 grid gap-2">
              <Button variant="tinted" onClick={runTest}><LinkIcon size={18} /> Test</Button>
              <Button onClick={finish}><CircleCheck size={18} /> {done ? 'Done' : 'It works, finish'}</Button>
            </div>
          </>
        )}
      </section>
      <div className="mt-3 flex gap-2">
        <Button variant="gray" className="flex-1" disabled={i === 0} onClick={() => setI(i - 1)}><ChevronLeft size={18} /> Back</Button>
        {!last && <Button variant="gray" className="flex-1" onClick={() => setI(i + 1)}>Next <ChevronRight size={18} /></Button>}
      </div>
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
        <span className="flex shrink-0 items-center gap-1 text-[14px] text-success"><CircleCheck size={17} /> On</span>
      ) : (
        <span className="shrink-0 text-[14px] font-medium text-accent">Set up</span>
      )}
    </button>
  );
}

export default function SetupWizard({ open, onClose, settings = {} }) {
  const [guide, setGuide] = useState(null);
  const [stmtOpen, setStmtOpen] = useState(false);
  const standalone = typeof window !== 'undefined' && (window.navigator.standalone || window.matchMedia?.('(display-mode: standalone)').matches);
  const close = () => {
    setGuide(null);
    onClose();
  };
  return (
    <>
      <BottomSheet open={open} onClose={close} title="Auto-logging" tall>
        {guide ? (
          <Guide id={guide} done={!!settings[GUIDES[guide].setting]} onBack={() => setGuide(null)} onClose={close} />
        ) : (
          <>
            <p className="mb-3 px-1 text-[15px] text-secondary">
              All channels use only Safari and Apple’s built-in <K>Shortcuts</K> app — zero extra apps or backend.
            </p>

            <div className="mb-4 flex gap-2.5 rounded-2xl bg-success/10 p-3 text-[13px] leading-snug text-label">
              <ShieldCheck size={18} className="mt-0.5 shrink-0 text-success" />
              <span>
                <b>Private # links:</b> new Magic Links put transaction text after <code className="font-mono font-semibold">#</code> so it stays inside Safari and never reaches GitHub’s servers. Old <code className="font-mono">?pay=</code> links still work.
              </span>
            </div>

            <div className="mb-4 space-y-2">
              <OptionTile g={GUIDES.wallet} done={settings.autolog_wallet} onClick={() => setGuide('wallet')} sub="Every tap-to-pay, all cards, one automation" />
              <OptionTile g={GUIDES.email} done={settings.autolog_email} onClick={() => setGuide('email')} sub="Bank email alerts + Uber Eats, Takealot, Apple & Netflix receipts" />
              <OptionTile g={GUIDES.sms} done={settings.autolog_sms} onClick={() => setGuide('sms')} sub="Card swipes, online and debit orders from bank SMS" />
              <OptionTile g={GUIDES.quick} done={settings.autolog_quick} onClick={() => setGuide('quick')} sub="Hey Siri, Control Center, or Lock Screen one-liner" />
              <OptionTile g={GUIDES.ocr} done={settings.autolog_ocr} onClick={() => setGuide('ocr')} sub="Share a bank app notification screenshot or receipt photo" />
              <OptionTile g={GUIDES.statement} done={settings.autolog_statement} onClick={() => setGuide('statement')} sub="Share a bank statement PDF directly via iOS Shortcuts" />
            </div>

            <button
              onClick={() => { close(); setStmtOpen(true); }}
              className="mb-5 flex w-full items-center gap-3 rounded-2xl bg-card p-4 text-left active:opacity-70"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-white">
                <FileSpreadsheet size={22} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] font-semibold">Bank Statement Import</span>
                <span className="block text-[13px] text-secondary">Catch up missed online & subscription charges via PDF, CSV, or OFX</span>
              </span>
              <span className="shrink-0 text-[14px] font-medium text-accent">Import</span>
            </button>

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
              <ClipboardPaste size={13} className="inline -mt-0.5" /> No Shortcuts? Copy any SMS, email, or receipt and tap <K>Paste alert</K> in the Inbox. <Zap size={13} className="inline -mt-0.5" /> App address: <span className="break-all">{appBaseUrl()}</span>
            </p>
          </>
        )}
      </BottomSheet>
      <StatementImportSheet open={stmtOpen} onClose={() => setStmtOpen(false)} />
    </>
  );
}
