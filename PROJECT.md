# PROJECT.md — Zero-Install iPhone Smart Budget Tracker (Safari PWA + Privacy ML)

> App name: **FlowBudget**. Status: Phases 1, 2 and 3 implemented (see §6).

## 0. Critical environment & phone-only workflow constraints

1. **Zero extra phone or laptop installs.**
   - iPhone: only built-in **Safari** + built-in **Apple Shortcuts**. No third-party apps.
   - Laptop: no admin rights, only standard Anaconda Python. No global npm installs or system tools.
   - All building and bundling happens in **GitHub Actions** (`.github/workflows/deploy.yml`) on every push to `main`, deploying to **GitHub Pages** (`https://<username>.github.io/<repo>/`) and uploading `dist/index.html` as a workflow artifact.
2. **Single-file HTML + installable iOS PWA.**
   - Vite + `vite-plugin-singlefile` + `base: './'`, so `npm run build` outputs a self-contained `dist/index.html` (all JS and CSS inlined) with relative paths (`./` and `window.location.origin + window.location.pathname`). Works in GitHub Pages subfolders and from the Home Screen (Safari → Share → Add to Home Screen → **Open as Web App off**, so Shortcuts shares Safari storage).
3. **Privacy-preserving, fractured Naive Bayes model** (`src/ml/naiveBayesClassifier.js`).
   - Scrub all PII before feature extraction (account/card numbers, digits, phone numbers, reference codes, exact currency amounts).
   - Fracture normalized tokens into overlapping character shards and sub-tokens, map them through a per-install salted, one-way FNV-1a numeric bucket hash (`bucket_0`..`bucket_255`), combined with coarse metadata buckets (amount tier `T1`–`T4`, `WKND`/`WKDY`, time block `MORN`/`AFT`/`EVE`/`NIGHT`).
   - Persist ONLY anonymized numeric bucket counts and class priors in `ml_model_state`. Never plaintext merchant names, SMS words, or reversible keys.

## 1. Product vision & target user
A **100% local-first, installable iPhone PWA** (React + Tailwind CSS + `lucide-react`, bundled into one self-contained `dist/index.html`, stored in `localStorage` with zero cloud backend, accounts, or API keys) following **Apple Human Interface Guidelines**.

**Core philosophy: "High-schooler simple, zero extra apps"**
- Only built-in iOS **Safari** and **Apple Shortcuts**. No third-party automation apps, no raw JSON payloads, no tokens.
- Runs over GitHub Pages HTTPS in Safari (**Add to Home Screen**), with 1-tap Magic URLs (`?sms=...` and `?amount=&merchant=`), share/URL query intake, and 1-tap Clipboard Paste.

## 2. Data models
1. **Transaction**: `id` (UUID), `amount` (positive for spend), `currency` (default `"ZAR"`), `merchant` (normalized), `occurred_at` (ISO), `source` (`"sms" | "wallet" | "share" | "manual"`), `account_label`, `raw_text`, `category` (string | null), `predicted_category` (string | null), `prediction_confidence` (0–1), `note`, `status` (`"unlabeled" | "labeled"`), `dedupe_key`.
   Internal helpers: `trained_label` (what the model was taught, so corrections can be un-learned), `auto_labeled`, `merged_sources`, `created_at`.
2. **Category**: `id`, `name`, `icon` (Lucide name), `color` (iOS palette hex), `monthly_budget` (number | null).
3. **UserSettings**: `currency` (`"ZAR"`), `month_start_day` (`1`), `auto_apply_high_confidence` (`true`, threshold `0.80`), `ml_model_state` (anonymized bucket counts & priors only).

## 3. Core engines
1. **SA bank SMS & Wallet parser** — `src/parser/transactionParser.js`
   - FNB, Capitec, Standard Bank, Absa (comma format), Nedbank, TymeBank, Discovery Bank and Apple Pay/Wallet strings.
   - Amount after `R`/`ZAR` (`R1,249.50`, `R 85.00`, `R-450.00`, `ZAR 1 249,50`), ignoring balance/available amounts.
   - Merchant after `@` / `at` / `to` / `from`; account hint (`··1234` or "Main Account").
   - Filters OTPs, credits (`paid into`, `credited`, `received`, refunds), balance alerts and marketing → `is_debit = false`.
   - **5-minute cross-source dedupe**: same amount (to the cent) + fuzzy merchant match (bigram Dice ≥ 0.6) within ±5 minutes → merged.
2. **Fractured & anonymized Naive Bayes** — `src/ml/naiveBayesClassifier.js`
   - `scrubPII` → tokens (bank boilerplate and suburb words removed) → character trigrams + 4-char prefix/suffix shards → `FNV-1a(salt ‖ probe ‖ shard) mod 256` (3 probes per shard, count-min style) → weighted bucket counts. The merchant's first word (brand) is weighted ×3.
   - Coarse meta features: `T1` (<R100), `T2` (<R500), `T3` (<R2,000), `T4`; `WKDY`/`WKND`; `MORN`/`AFT`/`EVE`/`NIGHT`.
   - Incremental `partialFit` on every label/correction (corrections un-learn the old label with weight −1).
   - Pre-seeded anonymized baseline priors for `Groceries`, `Transport`, `Eating out`, `Bills`, `Entertainment`, `Health`, `Shopping`, `Savings`, `Other` (hashed at first launch, no plaintext kept).
   - Calibrated confidence (shard evidence scaled to an effective feature count) so the pill shows honest percentages.
3. **Zero-app-install iPhone connection** — `src/features/connect/`
   - URL intake (`?sms=`, `?amount=&merchant=&source=wallet`, share-target `?text=&title=&url=`) with `history.replaceState` cleanup (no double logging on refresh).
   - 1-tap clipboard paste (Inbox "Paste" button and `+` sheet).
   - In-app guide: Step 1 Add to Home Screen (Open as Web App off), Step 2 one Shortcuts Message automation, Step 3 simulator; Apple Pay automation and Paste are under Extras (see §9) (Message / Transaction → URL Encode → URL → Open URLs) with **Copy Magic Link** built from `window.location.origin + window.location.pathname`, Step 3 **Simulate Bank SMS** (FNB, Capitec, Standard Bank, Absa, Apple Pay, OTP).
   - Known iOS limit: links open in Safari, and Home Screen web apps keep separate storage from Safari. The wizard therefore also offers **Clipboard mode** (automation copies the SMS; open the app and tap Paste).

## 4. Apple HIG mobile UI
- `min-h-[100dvh]`, `env(safe-area-inset-*)`, no horizontal scroll at 375px, ≥44×44px tap targets, 16px inputs, Light default with Auto/Dark options (`#F8F8FB`/`#000000` grouped backgrounds, `#FFFFFF`/`#1C1C1E` `rounded-2xl` cards), single accent iOS Blue (`#007AFF`/`#0A84FF`), category colours only on chips and charts.
- **4-tab frosted bottom bar**
  1. **Inbox** (live unread badge): newest-first unlabeled cards with ML pill (`Groceries · 92%`), swipe-right or ✓ to accept, tap → bottom sheet (drag handle, category chips, note, Save), 1-tap **Paste alert**, **Add** (Quick log, Batch paste, CSV/OFX import, Manual), and inline Quick log bar.
  2. **Overview**: payday-aware month selector, total spent, interactive donut, budget bars (amber ≥80%, red ≥100%), top merchants, dismissible 7-day backup reminder.
  3. **Transactions**: search + Category / Source / Date filter pills, grouped by day, tap to edit or delete.
  4. **Settings**: Auto-logging hub (Apple Pay `#pay=`, Email & Receipts `#email=`, Bank SMS `#sms=`, Siri Quick Log `#quick=`, Screenshot OCR `#ocr=`, Statement Import + simulator), Repeats every month, Categories & Budgets editor, Smart Auto-Label toggle, Privacy & ML Brain stats / rebuild / reset, Appearance (Light / Auto / Dark), Currency & Payday, Statement Import / Export CSV / Backup JSON / Restore / Erase, Check for updates.

## 5. Seed data
9 default categories and an **empty** transaction list on first launch (8 realistic South African sample transactions available on request via **Try with sample data** or Settings → Load sample data).

## 6. Phases
| Phase | Scope | Status |
|---|---|---|
| 1 — Foundation | Vite single-file build, Tailwind HIG tokens, data store + seed, SMS parser + dedupe, privacy Naive Bayes, unit tests | ✅ |
| 2 — App UI | Inbox, Overview, Transactions, Settings, bottom sheets, donut, budgets, category editor, ML Brain, CSV/JSON | ✅ |
| 3 — iPhone connection & deploy | Magic URL / share / clipboard intake, setup wizard + simulator, PWA manifest + offline service worker, GitHub Actions → Pages + artifact | ✅ |

## 7. Repository map
```
.github/workflows/deploy.yml     build, test, upload dist/index.html artifact, deploy to Pages
index.html                       iOS PWA meta tags
public/                          manifest, icons, offline service worker (copied next to index.html)
src/parser/transactionParser.js  SA bank SMS + Wallet parser, 5-min dedupe
src/ml/naiveBayesClassifier.js   fractured, salted, bucketed Naive Bayes
src/data/                        store (localStorage), defaults + seed data
src/features/connect/            URL/share/clipboard intake, setup wizard, simulator presets
src/tabs/                        Inbox, Overview, Transactions, Settings
src/components/                  bottom sheet, rows, chips, donut, toast
tests/                           node:test suites (no extra installs)
```

## 8. Deploy (once)
1. Push to `main` on GitHub.
2. Repo **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Open **Actions**, re-run the latest "Build & Deploy" run if it ran before step 2. The app is live at `https://<username>.github.io/<repo>/`.

## 9. Decision log
- **2026-11-30 — Paste first, Shortcuts optional.** The owner prefers not to use the Shortcuts app. The Inbox now leads with **Paste SMS** and **Add cash**; Shortcuts automations live in a collapsed "Optional: automatic logging" section of the guide. Without Shortcuts nothing logs automatically, because iOS does not let web apps read SMS or Wallet; each purchase is copy SMS → tap Paste.
- **2026-11-30 — Shortcuts back as the main auto-log path.** The owner chose to use the Shortcuts `Message` automation after all. The guide is now 3 short steps: (1) Add to Home Screen with **Open as Web App off**, so the icon opens the same Safari storage that Magic Links write to; (2) one Message automation (URL Encode → URL → Open URLs) with a Copy Magic Link button; (3) test. Apple Pay automation and Paste/Add cash sit under "Extras" and in the Inbox as backup.
- **2026-11-30 — Lighter look, empty start, delete with Undo.** Light appearance by default (Settings → Appearance: Light / Auto / Dark), softer weights and tints. New installs start empty; phones that had the 8 samples get them removed once on update (real entries kept). Entries delete by swipe-left (long swipe deletes at once) or the Delete button in the edit/label sheet, with a 5-second Undo.
- **2026-11-30 — Guided Apple Pay setup.** Settings → Auto-logging shows Bank SMS and Apple Pay as two options with on/off status. Each opens a one-step-per-screen guide (Copy link, Open Shortcuts button via `shortcuts://`, Test, Finish). Apple Pay now uses a single `?pay=<amount> at <merchant>` link built by a Shortcuts Text action → URL Encode → URL → Open URLs, so there is only one variable to insert into the URL; old `?amount=&merchant=` links still work.
- **2026-12-01 — Shorter, picture-based setup.** Owner found the 7-step guide clunky after a Shortcuts update. Each guide is now 4 screens (Copy link → Create the automation → Add the actions → Test). Screen 3 shows a picture of the finished automation (action blocks with blue variable pills) to match by eye, instead of step-by-step prose. Trigger wording covers both "Wallet" (iOS 26+) and "Transaction" (older).
- **2026-12-01 — Apple Pay is one automation per card.** On the owner's iPhone the Wallet trigger accepts only one card. The guide says so, and its last screen offers "It works, add another card" (jumps back to the Create step); Settings counts cards set up. The owner's banks don't fit the SMS route, so Apple Pay is their main auto-log path.
- **2026-12-01 — Beginner-level, tap-by-tap guide.** The owner (new to Shortcuts) ended up in a normal shortcut ("Receive … from Nowhere"), where Run Immediately doesn't exist, and couldn't tell how to insert variables. Each guide now numbers every single tap (Automation tab → + → Wallet/Message → one card/sender → Run Immediately on the same screen → Next → New Blank Automation; Search bar to add each action; tap inside a box → blue row above keyboard → Shortcut Input → tap the bubble → Amount/Merchant), warns when you're in a normal shortcut, and ends with a picture to check against. Apple Pay: 7 screens; Bank SMS: 6.
- **2026-12-01 — Guide matches the new Shortcuts layout.** Library → Automation → round + → close the "What do you want your shortcut to do?" box → blue Automation chip → "When Any Card is tapped". One automation covers every card, so the per-card loop and card count are gone. Searching "Wallet" only finds app actions, so the guide warns against it. Run Immediately is described as "if asked / check ⚙︎" because its location isn't confirmed on this layout.
- **2026-12-01 — Purchases that are never tapped.** Subscriptions and in-app/online orders don't fire the Wallet tap trigger, and iOS gives web apps no way to read Wallet history. Added: (1) "Repeats every month" on any entry and on manual add; due copies are logged when the app opens (`runRecurring`, rules in `state.recurring`, same day each month, clamped to month end); (2) manual add now covers card or cash; (3) the bank SMS automation remains the catch-all for card-not-present charges.
- **2026-12-02 — PR #1 (`5a32654`): Real-world Apple Pay tap fixes.** `?pay=` now tolerates a missing space around `at` and non-breaking spaces / decimal commas (e.g. `R 250,98at Dis-Chem`). Setup guide warns about split URL slots and testing with ▶. Manual add handles cleared date inputs safely.
- **2026-12-02 — PR #2 (`c53ad75`): In-app update mechanism.** Each build emits `version.json` with a build id. App checks on open/foreground, shows an update banner when newer, supports pull-to-refresh on any tab, and adds Settings → Check for updates.
- **2026-12-22 — Multi-channel capture, private `#hash` links & v1 fixes.** Reconciled outdated notes (Open as Web App **off** so Shortcuts shares Safari storage; Light appearance default; empty start with optional sample data). Added:
  - Private `#hash` Magic Links (`#pay=`, `#email=`, `#sms=`, `#quick=`, `#ocr=`) so purchase text stays inside Safari and never reaches GitHub's servers (legacy `?pay=`, `?sms=`, `?amount=&merchant=`, and share-target `?title=&text=&url=` remain supported).
  - Dedicated Email / Digital Receipt parser (bank email alerts + Uber Eats, Takealot, Checkers Sixty60, Apple, Netflix, Spotify, etc.), prioritizing final totals over subtotals/delivery/VAT.
  - Notification / Receipt Screenshot OCR cleanup (`cleanNotificationOcr`), Siri/Lock Screen natural-language Quick Log (`parseQuickExpense`), and multi-message Batch Paste (`parseBatchText`).
  - 100% on-device CSV/TSV/OFX/QFX Bank Statement importer (`src/parser/statementParser.js`, `StatementImportSheet.jsx`) with duplicate detection preview and a sample SA statement.
  - Fixed known v1 bugs: renaming/deleting a category updates linked `recurring` rules; editing a repeating transaction updates its `recurring` rule; ±24h dedupe window for `recurring` and `statement` sources; corrected Apple Pay and Bank SMS guide wording; non-reloading `#hash` Test triggers; backup timestamp tracking and a gentle dismissible 7-day backup reminder card on Overview.
- **2026-12-22 — On-device PDF bank statement import.** Added zero-dependency `src/parser/pdfExtractor.js` (uses native `DecompressionStream` for FlateDecode, PNG predictors, PDF 1.5+ `/ObjStm`, `/ToUnicode` CMaps, and Y-row table reconstruction), `parseTextStatement()` in `src/parser/statementParser.js` (Standard Bank, FNB balance-delta debit/credit detection, Capitec space-thousands/comma-decimals, Absa/Nedbank `DR`/`CR` + wrapped lines), password-protected/scanned PDF help notices + **Try sample SA PDF** in `StatementImportSheet.jsx`, and a **Share PDF Statement (`#statement=`)** Shortcuts Share Sheet channel using iOS's built-in *Get Text from PDF*.
- **2026-12-23 — FlowBudget CSV re-import & zero-login cross-browser merge.** Added `parseFlowBudgetCsv()` (quote-aware RFC-4180 record splitter preserving exact `id`, ISO `occurred_at`, positive `amount`, `category`, `note`, `source`, `account_label`), exact-ID dedupe/enrichment + auto-category creation in `store.js`, and `mergeBackup()` (merges transactions, custom categories, and recurring rules across Safari / Home Screen / Chrome without overwriting local data). **Settings → Restore or merge backup** now accepts both `.json` (offering **Merge** vs **Replace**) and `.csv`.
