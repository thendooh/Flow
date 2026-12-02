import { useEffect, useRef, useState } from 'react';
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
/** A variable token, drawn like the blue pills in the Shortcuts editor. */
const Tok = ({ children }) => <span className="mx-0.5 inline-block rounded-md bg-accent/15 px-1.5 py-0.5 text-[13px] font-medium text-accent">{children}</span>;

/** A picture of one finished Shortcuts action, so you can match it by eye. */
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

/** Numbered list of single taps. */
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

const startScreen = (trigger) => ({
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
      {WRONG_PLACE}
    </>
  ),
});

const urlScreen = (n, prev) => ({
  title: 'Add “URL” and “Open URLs”',
  body: ({ copy, link }) => (
    <>
      <Taps>
        <T n={n}><SearchAdd name="URL" /> Pick the one called just <K>URL</K>.</T>
        <T n={n + 1}>Come back to FlowBudget and tap <K>Copy link</K> below.</T>
        <T n={n + 2}>In Shortcuts, tap inside the URL box, tap again and choose <K>Paste</K>. There must be no space or empty line after <K>?pay=</K>.</T>
        <T n={n + 3}>Keep the cursor at the very end. In the row of blue buttons above the keyboard, tap <Tok>{prev}</Tok>.</T>
        <T n={n + 4}><SearchAdd name="Open URLs" /></T>
        <T n={n + 5}>Tap <K>Done</K> in the top-right corner.</T>
        <Note warn><b>It must be one link.</b> If <Tok>{prev}</Tok> lands in its own slot (an empty gap between it and the link), delete that slot and add it again right after <K>?pay=</K> in the same box. Otherwise a real tap says <i>Invalid URL</i>.</Note>
        <Note warn><b>Don’t test it with the ▶ button.</b> Nothing was bought, so Amount and Merchant are empty and Shortcuts says <i>Invalid URL</i>. Test with a real tap instead.</Note>
      </Taps>
      <Button onClick={copy} className="mt-4 w-full"><Copy size={18} /> Copy link</Button>
      <p className="mt-2 break-all text-[13px] text-secondary">{link}</p>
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
          <ActionBlock key={a.name} n={k + 1} name={a.name} color={a.color}>{a.body}</ActionBlock>
        ))}
      </div>
      <Note>Something off? Tap a block in Shortcuts to fix it, or tap the <K>✕</K> on it to remove it and add it again.</Note>
    </>
  ),
});

const GUIDES = {
  sms: {
    title: 'Bank SMS',
    icon: MessageSquare,
    color: '#34C759',
    setting: 'autolog_sms',
    link: magicSmsLink,
    test: () => `${magicSmsLink()}${encodeURIComponent(SAMPLE_SMS)}`,
    screens: [
      startScreen(
        <>
          <T n={6}>Tap the <K>Message</K> trigger (e.g. “When I get a message…”). It becomes the first block.</T>
          <T n={7}>In that block, tap the sender and choose your bank’s SMS sender (e.g. FNB).</T>
          <Note>If your iPhone asks how it should run, choose <K>Run Immediately</K>. If it doesn’t ask, check the <K>⚙︎</K> button at the top right.</Note>
        </>
      ),
      {
        title: 'Add “URL Encode”',
        body: () => (
          <Taps>
            <T n={8}><SearchAdd name="URL Encode" /></T>
            <T n={9}>In the new block, tap the faded blue word (it may say <Tok>Text</Tok> or <Tok>Message</Tok>).</T>
            <T n={10}>From the list that pops up, choose <Tok>Shortcut Input</Tok>. The block now reads <i>URL Encode Shortcut Input</i>.</T>
          </Taps>
        ),
      },
      urlScreen(11, 'URL Encoded Text'),
      checkScreen((link) => [
        { name: 'URL Encode', color: '#8E8E93', body: <>Encode <Tok>Shortcut Input</Tok></> },
        { name: 'URL', color: '#007AFF', body: <>{shortLink(link)}<Tok>URL Encoded Text</Tok></> },
        { name: 'Open URLs', color: '#007AFF', body: <>Open <Tok>URL</Tok></> },
      ]),
    ],
  },
  wallet: {
    title: 'Apple Pay',
    icon: Wallet,
    color: '#FF9500',
    setting: 'autolog_wallet',
    link: magicWalletLink,
    test: () => `${magicWalletLink()}${encodeURIComponent('R52.00 at Vida e Caffe')}`,
    screens: [
      startScreen(
        <>
          <T n={6}>Tap <K>When Any Card is tapped</K>. It becomes the first block and covers all your cards, so you only need this once.</T>
          <Note>If your iPhone asks how it should run, choose <K>Run Immediately</K>. If it doesn’t ask, check the <K>⚙︎</K> button at the top right. It’s fine if you can’t find it, you’ll just get a small notification each time.</Note>
        </>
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
          <Taps>
            <T n={13}><SearchAdd name="URL Encode" /></T>
            <T n={14}>Check the block says <i>URL Encode</i> <Tok>Text</Tok>. If it shows something else, tap that blue word and choose <Tok>Text</Tok>.</T>
          </Taps>
        ),
      },
      urlScreen(15, 'URL Encoded Text'),
      checkScreen((link) => [
        { name: 'Text', color: '#FFCC00', body: <><Tok>Amount</Tok> at <Tok>Merchant</Tok></> },
        { name: 'URL Encode', color: '#8E8E93', body: <>Encode <Tok>Text</Tok></> },
        { name: 'URL', color: '#007AFF', body: <>{shortLink(link)}<Tok>URL Encoded Text</Tok></> },
        { name: 'Open URLs', color: '#007AFF', body: <>Open <Tok>URL</Tok></> },
      ]),
    ],
  },
};

function Guide({ id, done, onBack, cards = 0 }) {
  const g = GUIDES[id];
  const titles = ['Copy your link', ...g.screens.map((x) => x.title), 'Test it'];
  const [i, setI] = useState(0);
  const last = i === titles.length - 1;
  const multi = false;
  const copy = async () => {
    const ok = await copyText(g.link());
    toast(ok ? 'Link copied' : 'Could not copy. Long-press the link to copy it.', ok);
    if (ok && i === 0) setI(1);
  };
  const finish = (another) => {
    const n = multi ? cards + 1 : 0;
    updateSettings(multi ? { [g.setting]: true, wallet_cards: n } : { [g.setting]: true });
    toast(multi ? `Card ${n} is set up` : `${g.title} auto-logging is on`);
    if (another) setI(1);
    else onBack();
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
            <p className="text-[16px] leading-relaxed">
              You’ll build a small automation in Apple’s <K>Shortcuts</K> app (it’s already on your iPhone). It sends each {id === 'sms' ? 'bank SMS' : 'Apple Pay purchase'} to FlowBudget. Keep this screen open and switch back and forth as you go.
            </p>
            <p className="my-3 select-all break-all rounded-lg bg-grouped p-2 font-mono text-[13px]">{g.link()}</p>
            <Button onClick={copy} className="w-full"><Copy size={18} /> Copy link and start</Button>
          </>
        )}
        {screen && screen.body({ copy, link: g.link() })}
        {last && (
          <>
            <Taps>
              <T n="✓">Back in FlowBudget, tap <K>Test</K>. A sample purchase should appear in your Inbox.</T>
              <T n="✓">Then {multi ? 'pay for something small with that card to try it for real' : 'wait for your next bank SMS'}.</T>
            </Taps>
            <div className="mt-4 grid gap-2">
              <Button variant="tinted" onClick={() => (window.location.href = g.test())}><LinkIcon size={18} /> Test</Button>
              <Button onClick={() => finish(false)}><CircleCheck size={18} /> {!multi && done ? 'Done' : 'It works, finish'}</Button>
              {multi && <Button variant="gray" onClick={() => finish(true)}>It works, add another card</Button>}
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
        <Guide id={guide} done={!!settings[GUIDES[guide].setting]} cards={settings.wallet_cards || 0} onBack={() => setGuide(null)} />
      ) : (
        <>
          <p className="mb-4 px-1 text-[15px] text-secondary">
            Log purchases without typing. Uses Apple’s built-in <K>Shortcuts</K> app. Set each one up once, about a minute each.
          </p>
          <div className="mb-5 space-y-2">
            <OptionTile g={GUIDES.sms} done={settings.autolog_sms} onClick={() => setGuide('sms')} sub="Card swipes, online and debit orders, from your bank’s SMS" />
            <OptionTile g={GUIDES.wallet} done={settings.autolog_wallet} onClick={() => setGuide('wallet')} sub={'Every tap-to-pay, all cards, one automation'} />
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
