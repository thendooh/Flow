# FlowBudget

Local-first budget tracker for iPhone. Built entirely by GitHub Actions, served by GitHub Pages, installed from Safari. No app store, no accounts, no cloud: your data stays on your phone.

## Capture channels (zero extra apps)

All automatic links use **private `#hash` fragments** so transaction details stay inside Safari and are never sent to GitHub's servers (legacy `?pay=` / `?sms=` links still work):

- **Apple Pay taps (`#pay=`)** — Shortcuts `When Any Card is tapped` automation (one automation covers all cards).
- **Email alerts & digital receipts (`#email=`)** — Shortcuts Email automation for bank alerts (Standard Bank MyUpdates, FNB inContact, etc.) plus Uber Eats, Takealot, Checkers Sixty60, Apple, Netflix, and Spotify receipts.
- **Bank SMS (`#sms=`)** — Shortcuts Message automation for SA bank SMS alerts (OTPs, credits, balances, and promos are filtered out).
- **Siri & Lock Screen Quick Log (`#quick=`)** — One-line natural-language phrases like `"R185 Uber Eats"`, `"45 coffee cash"`, or `"R199 Netflix monthly"`.
- **Notification / Receipt Screenshot OCR (`#ocr=`)** — iOS Share Sheet shortcut using built-in *Extract Text from Image* for bank app push notifications or receipt photos.
- **PDF, CSV & OFX Bank Statement Import** — 100% on-device parser for Standard Bank, FNB, Capitec, Absa, Nedbank, TymeBank, Discovery Bank, and Investec. Upload a `.pdf` (or `.csv`/`.ofx`/`.qfx`) file directly, paste copied PDF text, or use the **Share PDF Statement (`#statement=`)** iOS Share Sheet shortcut (uses Apple's built-in *Get Text from PDF*). Duplicate detection matches against already-logged alerts.
- **1-Tap Paste & Batch Paste** — Paste a single SMS, email receipt, OCR snippet, or multiple alerts separated by blank lines right in the Inbox.
- **Sync between Safari, Home Screen & Chrome (no login)** — Export CSV or Backup JSON from one browser, then use **Settings → Restore or merge backup** (or **Import PDF / CSV**) in the other to **Merge** entries, custom categories, and monthly repeats by exact ID without overwriting local data (or **Replace** everything).

**Turn on hosting (once):** repo **Settings → Pages → Source: GitHub Actions**, then re-run the latest workflow in the **Actions** tab.

**Install on iPhone:** open `https://thendooh.github.io/Flow/` in Safari → **Share** → **Add to Home Screen** → switch **Open as Web App off** → **Add**. Switching it **off** lets the Home Screen icon share Safari storage with Apple Shortcuts automations. Then in the app: **Settings → Auto-logging**.

Full spec and decision log: [PROJECT.md](PROJECT.md).
