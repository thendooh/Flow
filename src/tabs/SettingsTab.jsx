import { useMemo, useRef, useState } from 'react';
import { Smartphone, Zap, Sparkles, ShieldCheck, Brain, RotateCcw, Download, Upload, FileText, FileSpreadsheet, Trash2, Calendar, Banknote, Plus, Check, ChevronRight, Repeat, RefreshCw } from 'lucide-react';
import { LargeTitle, Section, Row, Toggle, Button, CategoryIcon, Field, inputCls } from '../components/ui.jsx';
import BottomSheet from '../components/BottomSheet.jsx';
import StatementImportSheet from '../components/StatementImportSheet.jsx';
import SetupWizard from '../features/connect/SetupWizard.jsx';
import { CATEGORY_ICONS } from '../components/icons.js';
import { IOS_COLORS } from '../data/defaults.js';
import { CURRENCIES, money } from '../utils/format.js';
import { modelStats } from '../ml/naiveBayesClassifier.js';
import { updateSettings, saveCategory, deleteCategory, resetModel, importBackup, mergeBackup, addTransactionsBatch, eraseAll, refreshPredictions, loadSampleData, clearSampleData, stopRepeat, recordBackup } from '../data/store.js';
import { parseStatement } from '../parser/statementParser.js';
import { seedTransactions } from '../data/defaults.js';
import { toast } from '../components/Toast.jsx';
import { checkForUpdate, applyUpdate, buildLabel } from '../utils/updates.js';

async function saveFile(name, content, type) {
  const blob = new Blob([content], { type });
  try {
    const file = new File([blob], name, { type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function CategoryEditor({ cat, onClose, currency }) {
  const [name, setName] = useState(cat?.name || '');
  const [icon, setIcon] = useState(cat?.icon || 'Tag');
  const [color, setColor] = useState(cat?.color || IOS_COLORS[0]);
  const [budget, setBudget] = useState(cat?.monthly_budget ? String(cat.monthly_budget) : '');
  const [confirm, setConfirm] = useState(false);
  if (!cat) return null;
  const isNew = !cat.id;
  const save = () => {
    const n = name.trim();
    if (!n) return toast('Give the category a name.', false);
    const b = parseFloat(String(budget).replace(',', '.'));
    saveCategory({ ...cat, name: n, icon, color, monthly_budget: b > 0 ? b : null });
    refreshPredictions();
    toast(isNew ? `Added ${n}` : `Saved ${n}`);
    onClose();
  };
  const del = () => {
    if (!confirm) return setConfirm(true);
    deleteCategory(cat.id);
    toast(`Deleted ${cat.name}. Its transactions are back in the Inbox.`);
    onClose();
  };
  return (
    <BottomSheet open onClose={onClose} title={isNew ? 'New category' : 'Edit category'} footer={
      <div className="flex gap-3">
        {!isNew && <Button variant="danger" onClick={del} className={confirm ? 'flex-1' : 'w-[56px]'}><Trash2 size={20} />{confirm && 'Tap again to delete'}</Button>}
        {!confirm && <Button onClick={save} className="flex-1">Save</Button>}
      </div>
    }>
      <div className="mb-4 flex justify-center"><CategoryIcon category={{ icon, color }} size={64} /></div>
      <div className="space-y-3">
        <Field label="Name"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Kids" /></Field>
        <Field label={`Monthly budget (${currency})`}><input className={inputCls} inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="No budget" /></Field>
      </div>
      <p className="mb-2 mt-4 px-1 text-[13px] text-secondary">Colour</p>
      <div className="flex flex-wrap gap-2">
        {IOS_COLORS.map((c) => (
          <button key={c} aria-label={`Colour ${c}`} onClick={() => setColor(c)} className="flex h-11 w-11 items-center justify-center rounded-full" style={{ background: c }}>
            {color === c && <Check size={20} color="#fff" strokeWidth={3} />}
          </button>
        ))}
      </div>
      <p className="mb-2 mt-4 px-1 text-[13px] text-secondary">Icon</p>
      <div className="grid grid-cols-6 gap-2">
        {Object.entries(CATEGORY_ICONS).map(([k, Icon]) => (
          <button key={k} aria-label={k} onClick={() => setIcon(k)} className={`flex h-11 items-center justify-center rounded-xl ${icon === k ? 'text-white' : 'bg-card text-label'}`} style={icon === k ? { background: color } : undefined}>
            <Icon size={20} />
          </button>
        ))}
      </div>
    </BottomSheet>
  );
}

export default function SettingsTab({ state, wizardOpen, setWizardOpen }) {
  const { settings, categories, transactions } = state;
  const cur = settings.currency;
  const [editing, setEditing] = useState(null);
  const [sheet, setSheet] = useState(null); // 'brain' | 'erase'
  const [stmtOpen, setStmtOpen] = useState(false);
  const [pendingBackup, setPendingBackup] = useState(null);
  const fileRef = useRef(null);
  const stats = useMemo(() => modelStats(settings.ml_model_state), [settings.ml_model_state]);
  const labeled = transactions.filter((t) => t.status === 'labeled');
  const auto = transactions.filter((t) => t.auto_labeled).length;
  const hasSamples = useMemo(() => transactions.some((t) => seedTransactions().some((s) => s.raw_text === t.raw_text && s.merchant === t.merchant)), [transactions]);

  const lastBackupText = settings.last_backup_at
    ? `Last backup: ${new Date(settings.last_backup_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
    : 'Not backed up yet';

  const exportCsv = () => {
    const cols = ['id', 'occurred_at', 'amount', 'currency', 'merchant', 'category', 'source', 'account_label', 'note', 'status', 'predicted_category', 'prediction_confidence'];
    const rows = [cols.join(','), ...transactions.map((t) => cols.map((c) => csvCell(t[c])).join(','))];
    saveFile(`flowbudget-${new Date().toISOString().slice(0, 10)}.csv`, rows.join('\n'), 'text/csv');
  };
  const backup = async () => {
    await saveFile(`flowbudget-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ app: 'FlowBudget', exported_at: new Date().toISOString(), ...state }, null, 2), 'application/json');
    recordBackup();
    toast('Backup saved');
  };
  const restore = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const text = await f.text();
      const isCsv = /\.csv$/i.test(f.name) || f.type === 'text/csv';
      if (isCsv) {
        const res = parseStatement(text, { filename: f.name });
        if (!res.transactions.length) return toast('No transactions found in that CSV.', false);
        const batch = addTransactionsBatch(res.transactions);
        const parts = [];
        if (batch.added) parts.push(`Merged ${batch.added} new`);
        if (batch.merged) parts.push(`${batch.merged} already here`);
        return toast(parts.join(' · ') || 'Nothing new to merge');
      }
      const data = JSON.parse(text);
      if (!data || !Array.isArray(data.transactions) || !Array.isArray(data.categories) || !data.settings) {
        throw new Error('This file is not a FlowBudget backup.');
      }
      if (transactions.length === 0) {
        importBackup(data);
        toast('Backup restored');
      } else {
        setPendingBackup(data);
      }
    } catch (err) {
      toast(err.message || 'Could not read that file.', false);
    }
  };

  return (
    <div className="pb-tabbar">
      <LargeTitle title="Settings" />
      <div className="px-4 pt-2">
        <Section footer="Uses only Safari and Apple’s built-in Shortcuts app. No extra apps, accounts or API keys.">
          <button onClick={() => setWizardOpen(true)} className="flex w-full items-center gap-3 p-4 text-left active:bg-fill/20">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-accent text-white"><Smartphone size={26} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] font-semibold">Auto-logging</span>
              <span className="mt-1 flex flex-wrap gap-1.5">
                {[
                  ['Apple Pay', settings.autolog_wallet],
                  ['Email', settings.autolog_email],
                  ['Bank SMS', settings.autolog_sms],
                  ['Siri', settings.autolog_quick],
                  ['Screenshot', settings.autolog_ocr],
                  ['PDF', settings.autolog_statement],
                ].map(([label, on]) => (
                  <span key={label} className={`rounded-full px-2 py-0.5 text-[12px] ${on ? 'bg-success/15 text-success' : 'bg-fill/15 text-secondary'}`}>
                    {label} {on ? 'on' : 'off'}
                  </span>
                ))}
              </span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-tertiary" />
          </button>
        </Section>

        <Section title="Repeats every month" footer={(state.recurring || []).length ? 'These log themselves on their day each month. Tap one to stop it.' : 'Subscriptions and debit orders: open any entry and switch on “Repeats every month”, or add one with +.'}>
          {(state.recurring || []).map((r, i, all) => (
            <Row key={r.id} icon={Repeat} iconBg="#5856D6" title={r.merchant} subtitle={`${money(r.amount, cur)} · next ${new Date(r.next_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}`} value="Stop" onClick={() => { stopRepeat(r.id); toast(`${r.merchant} stopped repeating`); }} chevron={false} last={i === all.length - 1} />
          ))}
        </Section>

        <Section title="Categories & budgets" footer="Budget bars turn amber at 80% and red at 100%.">
          {categories.map((c) => (
            <Row key={c.id} title={c.name} value={c.monthly_budget ? money(c.monthly_budget, cur, { decimals: 0 }) : 'No budget'} onClick={() => setEditing(c)}>
              <span className="order-first -ml-1"><CategoryIcon category={c} size={30} /></span>
            </Row>
          ))}
          <Row icon={Plus} title="Add category" onClick={() => setEditing({ id: null, name: '', icon: 'Tag', color: IOS_COLORS[categories.length % IOS_COLORS.length], monthly_budget: null })} chevron={false} last />
        </Section>

        <Section title="Smart labels" footer={`When on, purchases FlowBudget is at least ${Math.round((settings.auto_apply_threshold || 0.8) * 100)}% sure about are labeled for you. Every label or correction you make teaches it.`}>
          <Row icon={Sparkles} iconBg="#AF52DE" title="Smart Auto-Label">
            <Toggle label="Smart Auto-Label" checked={settings.auto_apply_high_confidence} onChange={(v) => updateSettings({ auto_apply_high_confidence: v })} />
          </Row>
          <Row icon={Brain} iconBg="#FF2D55" title="Privacy & ML Brain" value={`${stats.userExamples} learned`} onClick={() => setSheet('brain')} last />
        </Section>

        <Section title="Appearance">
          <div className="p-2">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-fill/10 p-1" role="radiogroup" aria-label="Appearance">
              {[['light', 'Light'], ['auto', 'Auto'], ['dark', 'Dark']].map(([id, label]) => {
                const on = (settings.appearance || 'light') === id;
                return (
                  <button key={id} role="radio" aria-checked={on} onClick={() => updateSettings({ appearance: id })} className={`min-h-[40px] rounded-lg text-[15px] ${on ? 'bg-card font-medium shadow-sm' : 'text-secondary'}`}>
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </Section>

        <Section title="Money">
          <Row icon={Banknote} iconBg="#34C759" title="Currency">
            <select aria-label="Currency" value={cur} onChange={(e) => updateSettings({ currency: e.target.value })} className="min-h-[44px] max-w-[150px] bg-transparent text-right text-[17px] text-secondary outline-none">
              {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
            </select>
          </Row>
          <Row icon={Calendar} iconBg="#FF9500" title="Payday" subtitle="Budget month starts on" last>
            <select aria-label="Month start day" value={settings.month_start_day} onChange={(e) => updateSettings({ month_start_day: parseInt(e.target.value, 10) })} className="min-h-[44px] bg-transparent text-right text-[17px] text-secondary outline-none">
              {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d === 1 ? '1st' : d === 2 ? '2nd' : d === 3 ? '3rd' : d === 21 ? '21st' : d === 22 ? '22nd' : d === 23 ? '23rd' : `${d}th`}</option>)}
            </select>
          </Row>
        </Section>

        <Section title="Your data" footer={`${transactions.length} transactions stored only on this iPhone. ${lastBackupText}. Back up regularly before clearing Safari data.`}>
          <Row icon={FileSpreadsheet} iconBg="#FF9500" title="Import bank statement" subtitle="PDF, CSV, or OFX from any SA bank" onClick={() => setStmtOpen(true)} chevron={false} />
          <Row icon={FileText} iconBg="#34C759" title="Export CSV" onClick={exportCsv} chevron={false} />
          <Row icon={Download} iconBg="#007AFF" title="Backup JSON" onClick={backup} chevron={false} />
          <Row icon={Upload} iconBg="#5856D6" title="Restore or merge backup" subtitle="Merge JSON or CSV from Safari / Chrome, or replace all" onClick={() => fileRef.current?.click()} chevron={false} />
          {hasSamples ? (
            <Row icon={Sparkles} iconBg="#8E8E93" title="Remove sample data" onClick={() => toast(`Removed ${clearSampleData()} sample entries`)} chevron={false} />
          ) : (
            <Row icon={Sparkles} iconBg="#8E8E93" title="Load sample data" subtitle="8 example purchases to explore with" onClick={() => toast(`Added ${loadSampleData()} sample entries`)} chevron={false} />
          )}
          <Row icon={Trash2} iconBg="#FF3B30" title="Erase all data" danger onClick={() => setSheet('erase')} chevron={false} last />
          <input ref={fileRef} type="file" accept=".json,.csv,application/json,text/csv" className="hidden" onChange={restore} />
        </Section>
        <Section title="App" footer="FlowBudget checks for a new version each time you open it. You can also swipe down from the top of any screen. Updating never touches your entries.">
          <Row icon={RefreshCw} iconBg="#007AFF" title="Check for updates" subtitle={`This version: ${buildLabel()}`} onClick={async () => { toast('Checking…'); const b = await checkForUpdate(); if (b) applyUpdate(); else toast(navigator.onLine ? 'You have the latest version' : 'You are offline. Try again later.', navigator.onLine); }} chevron={false} last />
        </Section>
        <p className="pb-4 text-center text-[13px] text-secondary">FlowBudget · local-first · no cloud, no accounts</p>
      </div>

      <SetupWizard open={wizardOpen} onClose={() => setWizardOpen(false)} settings={settings} />
      <StatementImportSheet open={stmtOpen} onClose={() => setStmtOpen(false)} />
      {editing && <CategoryEditor key={editing.id || 'new'} cat={editing} currency={cur} onClose={() => setEditing(null)} />}

      <BottomSheet open={!!pendingBackup} onClose={() => setPendingBackup(null)} title="Restore or merge backup?">
        {pendingBackup && (
          <div className="space-y-3">
            <p className="px-1 text-[15px] leading-snug text-secondary">
              Backup has <b className="font-semibold text-label">{pendingBackup.transactions.length}</b> {pendingBackup.transactions.length === 1 ? 'entry' : 'entries'} · this browser has <b className="font-semibold text-label">{transactions.length}</b>.
            </p>
            <Button
              className="w-full"
              onClick={() => {
                const res = mergeBackup(pendingBackup);
                setPendingBackup(null);
                const parts = [];
                if (res.added) parts.push(`Merged ${res.added} new`);
                if (res.merged) parts.push(`${res.merged} already here`);
                if (res.categoriesAdded) parts.push(`+${res.categoriesAdded} categories`);
                toast(parts.join(' · ') || 'Everything was already here');
              }}
            >
              Merge into this browser
            </Button>
            <Button
              variant="danger"
              className="w-full"
              onClick={() => {
                importBackup(pendingBackup);
                setPendingBackup(null);
                toast('Backup restored');
              }}
            >
              Replace everything
            </Button>
            <p className="px-1 text-[13px] text-secondary">
              <b>Merge</b> keeps everything here and adds missing entries, categories, and monthly repeats from Safari or Chrome. <b>Replace</b> overwrites this browser with the backup.
            </p>
          </div>
        )}
      </BottomSheet>

      <BottomSheet open={sheet === 'brain'} onClose={() => setSheet(null)} title="Privacy & ML Brain">
        <div className="mb-4 grid grid-cols-2 gap-2">
          {[
            ['Learned from you', stats.userExamples],
            ['Auto-labeled', auto],
            ['Buckets in use', `${stats.bucketsUsed}/${stats.numBuckets}`],
            ['Model size', `${(stats.sizeBytes / 1024).toFixed(1)} KB`],
            ['Categories', stats.classes],
            ['Labeled purchases', labeled.length],
          ].map(([k, v]) => (
            <div key={k} className="rounded-2xl bg-card p-3">
              <p className="text-[22px] font-semibold tabular-nums">{v}</p>
              <p className="text-[13px] text-secondary">{k}</p>
            </div>
          ))}
        </div>
        <div className="mb-4 rounded-2xl bg-card p-4">
          <p className="mb-2 flex items-center gap-2 text-[17px] font-semibold"><ShieldCheck size={20} className="text-success" /> How your data is protected</p>
          <ul className="list-disc space-y-1.5 pl-5 text-[15px] leading-snug text-secondary">
            <li>Account numbers, card digits, phone numbers, reference codes and exact amounts are scrubbed before learning.</li>
            <li>Words are broken into tiny overlapping letter shards, then scrambled with a secret random salt made on this phone into 256 numbered buckets.</li>
            <li>Amounts become 4 rough tiers, and time becomes weekday/weekend plus morning/afternoon/evening/night.</li>
            <li>The saved brain holds only bucket counts and category totals. No merchant names or SMS words are ever stored in it.</li>
            <li>New Magic Links use <code className="font-mono">#</code> fragments so purchase details stay inside Safari and are never sent to GitHub’s servers.</li>
          </ul>
        </div>
        <div className="space-y-2">
          <Button variant="tinted" className="w-full" onClick={() => { resetModel({ retrain: true }); toast('Brain rebuilt from your labels with a new salt'); }}><RotateCcw size={18} /> Rebuild from my labels</Button>
          <Button variant="danger" className="w-full" onClick={() => { resetModel({ retrain: false }); toast('Brain reset to factory baseline'); setSheet(null); }}><Zap size={18} /> Reset brain</Button>
        </div>
      </BottomSheet>

      <BottomSheet open={sheet === 'erase'} onClose={() => setSheet(null)} title="Erase all data?">
        <p className="mb-4 px-1 text-[15px] text-secondary">This deletes every transaction, category and the ML brain from this iPhone, so you start fresh. It cannot be undone. Make a JSON backup first if you might want it back.</p>
        <Button variant="danger" className="w-full" onClick={() => { eraseAll(); setSheet(null); toast('All data erased'); }}><Trash2 size={18} /> Erase everything</Button>
      </BottomSheet>
    </div>
  );
}
