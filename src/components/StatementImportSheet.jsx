import { useMemo, useRef, useState } from 'react';
import { Upload, FileSpreadsheet, Check, Sparkles, ClipboardPaste, Info, Lock } from 'lucide-react';
import BottomSheet from './BottomSheet.jsx';
import { Button, CategoryIcon, inputCls } from './ui.jsx';
import { extractPdfText, isPdfBytes } from '../parser/pdfExtractor.js';
import { parseStatement, createSampleSaPdfBytes } from '../parser/statementParser.js';
import { findDuplicate } from '../parser/transactionParser.js';
import { predict } from '../ml/naiveBayesClassifier.js';
import { addTransactionsBatch, useStore } from '../data/store.js';
import { money, shortDateTime } from '../utils/format.js';
import { toast } from './Toast.jsx';

/** On-device PDF / CSV / OFX / pasted statement importer with duplicate detection preview. */
export default function StatementImportSheet({ open, onClose }) {
  const state = useStore();
  const { transactions: existing, categories, settings } = state;
  const cur = settings.currency;
  const fileRef = useRef(null);
  const [pasteMode, setPasteMode] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [loading, setLoading] = useState(false);
  const [pdfNotice, setPdfNotice] = useState(null); // null | { kind: 'encrypted' | 'no-text', message: string }
  const [parsed, setParsed] = useState(null);
  const [selected, setSelected] = useState({});

  const reset = () => {
    setPasteMode(false);
    setPasteText('');
    setLoading(false);
    setPdfNotice(null);
    setParsed(null);
    setSelected({});
  };

  const close = () => {
    reset();
    onClose();
  };

  const loadContent = (content, filename = '', formatHint) => {
    const res = parseStatement(content, { filename, formatHint });
    if (!res.transactions.length) {
      toast('No spending rows found. Check it is a PDF, CSV, or OFX bank statement.', false);
      return;
    }
    const catNames = categories.map((c) => c.name);
    const model = settings.ml_model_state;
    const rows = res.transactions.map((tx, idx) => {
      const exactMatch = tx.id && existing.some((e) => e.id === tx.id);
      const dup = !!exactMatch || !!findDuplicate(tx, existing);
      const pred = tx.category
        ? tx.category
        : predict(model, { merchant: tx.merchant, raw_text: tx.raw_text, amount: tx.amount, occurred_at: tx.occurred_at }, catNames).label;
      return { ...tx, _idx: idx, _dup: dup, _pred: pred };
    });
    const initSel = {};
    for (const r of rows) initSel[r._idx] = !r._dup;
    setPdfNotice(null);
    setParsed({ ...res, rows });
    setSelected(initSel);
  };

  const loadPdfBytes = async (bytes, filename = 'statement.pdf') => {
    setLoading(true);
    setPdfNotice(null);
    try {
      const extracted = await extractPdfText(bytes);
      if (!extracted.ok) {
        if (extracted.reason === 'encrypted') {
          setPdfNotice({
            kind: 'encrypted',
            message: 'This bank PDF is password-protected. On iPhone: open it in Files → enter your password → Share → Print → Save to Files (that removes the lock), OR select all & copy the text and paste it below.',
          });
          setPasteMode(true);
        } else if (extracted.reason === 'no-text') {
          setPdfNotice({
            kind: 'no-text',
            message: 'This PDF looks like a scanned image with no selectable text. Try copying text from your banking app, or share a screenshot to the Screenshot OCR shortcut.',
          });
          setPasteMode(true);
        } else {
          toast('Could not read text from that PDF.', false);
        }
        return;
      }
      loadContent(extracted.text, filename, 'pdf');
    } catch {
      toast('Could not read that PDF file.', false);
    } finally {
      setLoading(false);
    }
  };

  const onFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const isPdfName = /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
      if (isPdfName) {
        const buf = await f.arrayBuffer();
        await loadPdfBytes(buf, f.name);
        return;
      }
      const headBuf = await f.slice(0, 1024).arrayBuffer();
      if (isPdfBytes(headBuf)) {
        const buf = await f.arrayBuffer();
        await loadPdfBytes(buf, f.name);
        return;
      }
      const text = await f.text();
      loadContent(text, f.name);
    } catch {
      toast('Could not read that file.', false);
    }
  };

  const trySamplePdf = async () => {
    try {
      const bytes = await createSampleSaPdfBytes();
      await loadPdfBytes(bytes, 'sample-standard-bank.pdf');
    } catch {
      toast('Could not generate the sample PDF.', false);
    }
  };

  const chosenCount = useMemo(
    () => (parsed ? parsed.rows.filter((r) => selected[r._idx]).length : 0),
    [parsed, selected]
  );

  const toggleAll = (on) => {
    if (!parsed) return;
    const next = {};
    for (const r of parsed.rows) next[r._idx] = on;
    setSelected(next);
  };

  const doImport = () => {
    if (!parsed) return;
    const toImport = parsed.rows
      .filter((r) => selected[r._idx])
      .map(({ _idx, _dup, _pred, ...tx }) => tx);
    if (!toImport.length) return;
    const res = addTransactionsBatch(toImport);
    const parts = [];
    if (res.added) parts.push(`Imported ${res.added}`);
    if (res.merged) parts.push(`merged ${res.merged} duplicate${res.merged === 1 ? '' : 's'}`);
    toast(parts.join(', ') || 'Nothing imported');
    close();
  };

  return (
    <BottomSheet
      open={open}
      onClose={close}
      title="Import bank statement"
      tall
      footer={
        parsed ? (
          <div className="flex gap-2">
            <Button variant="gray" onClick={reset}>Back</Button>
            <Button onClick={doImport} disabled={chosenCount === 0} className="flex-1">
              Import {chosenCount} {chosenCount === 1 ? 'purchase' : 'purchases'}
            </Button>
          </div>
        ) : null
      }
    >
      {!parsed ? (
        <div className="space-y-3">
          <div className="rounded-2xl bg-card p-4">
            <div className="mb-2 flex items-center gap-2.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
                <FileSpreadsheet size={22} />
              </span>
              <div>
                <p className="text-[17px] font-semibold">100% on-device import</p>
                <p className="text-[13px] text-secondary">PDF, CSV, TSV, OFX, or QFX — never uploaded</p>
              </div>
            </div>
            <p className="text-[15px] leading-snug text-secondary">
              Pick a statement PDF (or CSV/OFX) from Standard Bank, FNB, Capitec, Absa, Nedbank, TymeBank, Discovery, or Investec. Also accepts FlowBudget’s own exported CSV to merge entries between Safari, Chrome, or Home Screen.
            </p>
          </div>

          {pdfNotice && (
            <div className="flex gap-2.5 rounded-2xl bg-warn/15 p-3.5 text-[14px] leading-snug text-label">
              {pdfNotice.kind === 'encrypted' ? <Lock size={18} className="mt-0.5 shrink-0 text-warn" /> : <Info size={18} className="mt-0.5 shrink-0 text-warn" />}
              <span>{pdfNotice.message}</span>
            </div>
          )}

          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.csv,.ofx,.qfx,.txt,application/pdf,text/csv,text/plain"
            className="hidden"
            onChange={onFile}
          />
          <Button onClick={() => fileRef.current?.click()} disabled={loading} className="w-full">
            <Upload size={18} /> {loading ? 'Reading PDF on your device…' : 'Choose PDF, CSV, or OFX file'}
          </Button>
          <Button variant="tinted" onClick={trySamplePdf} disabled={loading} className="w-full">
            <Sparkles size={18} /> Try sample SA PDF
          </Button>
          <Button variant="gray" onClick={() => setPasteMode(!pasteMode)} className="w-full">
            <ClipboardPaste size={18} /> {pasteMode ? 'Hide paste box' : 'Paste statement text'}
          </Button>

          {pasteMode && (
            <div className="space-y-2 pt-1">
              <textarea
                className={`${inputCls} min-h-[150px] font-mono text-[13px]`}
                placeholder="Paste copied PDF statement text, CSV, or OFX lines here..."
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
              />
              <Button onClick={() => loadContent(pasteText)} disabled={!pasteText.trim()} className="w-full">
                Preview purchases
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-2xl bg-card p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[17px] font-semibold">{parsed.bank || 'Bank statement'}</p>
                <p className="text-[13px] text-secondary">
                  {parsed.format.toUpperCase()} · {parsed.rows.length} {parsed.rows.length === 1 ? 'purchase' : 'purchases'} found
                  {parsed.skipped > 0 ? ` · ${parsed.skipped} credits/headers skipped` : ''}
                </p>
              </div>
              <div className="flex gap-2">
                <button onClick={() => toggleAll(true)} className="min-h-[36px] text-[14px] font-medium text-accent">All</button>
                <button onClick={() => toggleAll(false)} className="min-h-[36px] text-[14px] text-secondary">None</button>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl bg-card">
            {parsed.rows.map((r, i) => {
              const on = !!selected[r._idx];
              const cat = categories.find((c) => c.name === r._pred);
              return (
                <button
                  key={r._idx}
                  onClick={() => setSelected({ ...selected, [r._idx]: !on })}
                  className={`flex min-h-[60px] w-full items-center gap-3 px-3.5 py-2.5 text-left active:bg-fill/10 ${i < parsed.rows.length - 1 ? 'border-b border-separator/70' : ''}`}
                >
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${on ? 'border-accent bg-accent text-white' : 'border-separator bg-transparent'}`}>
                    {on && <Check size={14} strokeWidth={3} />}
                  </span>
                  <CategoryIcon category={cat} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[16px] font-medium">{r.merchant}</span>
                      <span className="shrink-0 text-[16px] tabular-nums">{money(r.amount, cur)}</span>
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-secondary">
                      <span>{shortDateTime(r.occurred_at)}</span>
                      {cat && <span className="rounded-full px-1.5 py-0.5 font-medium" style={{ background: `${cat.color}18`, color: cat.color }}>{cat.name}</span>}
                      {r._dup && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-warn/15 px-1.5 py-0.5 font-medium text-warn">
                          <Info size={11} /> Already logged
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </BottomSheet>
  );
}
