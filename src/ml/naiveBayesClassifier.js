// Fractured & anonymized multinomial Naive Bayes.
//
// Privacy design
// 1. scrubPII() removes account/card numbers, phone numbers, reference codes,
//    currency amounts, dates, times and every remaining digit BEFORE any feature
//    is built.
// 2. Remaining words are "fractured" into overlapping character shards
//    (trigrams with word boundaries) plus short prefix/suffix sub-tokens.
//    No whole word is ever used as a feature on its own.
// 3. Each shard is mapped through a one-way, per-install salted FNV-1a hash into
//    one of 256 numeric buckets. Many different shards share a bucket, so
//    the bucket counts cannot be turned back into words.
// 4. Exact amount and timestamp are reduced to coarse buckets only:
//    amount tier T1..T4, WKDY/WKND, MORN/AFT/EVE/NIGHT.
// 5. The persisted ml_model_state holds ONLY: salt, numeric bucket counts per class,
//    coarse meta counts per class and class document counts (priors).
//    No plaintext vocabulary, merchant names, SMS text or reversible keys.

export const NUM_BUCKETS = 256;
export const MODEL_VERSION = 2;
const ALPHA = 1; // Laplace smoothing
const META_KEYS = ['T1', 'T2', 'T3', 'T4', 'WKDY', 'WKND', 'MORN', 'AFT', 'EVE', 'NIGHT'];
const META_WEIGHT = 0.6; // coarse metadata matters less than text
// Shards of one word are strongly correlated, which makes plain Naive Bayes
// over-confident (everything reads 100%). Scaling the text evidence to an
// "effective" number of independent features gives honest confidence values.
const EFFECTIVE_FEATURES = 6;
const ALPHA_TEXT = 0.1;
const PROBES = 3;
const BASELINE_WEIGHT = 3;
const round4 = (x) => Math.round(x * 10000) / 10000;

// Boilerplate words found in every bank SMS carry no category signal.
const STOPWORDS = new Set(
  ('the a an and or of to from at on in for with by via your you has have was is been be it this that ' +
    'purchase purch pur spent spend paid payment reserved card acc account cheq cheque savs savings ' +
    'avail available bal balance total debit debited credit transaction trans pos tap apple pay wallet ' +
    'fnb capitec standard bank absa nedbank tymebank tyme discovery sbsa main using ref reference ' +
    'zar rand amt amount ending no nr num pty ltd za rsa sa www com co ' +
    'mall centre center cbd square plaza junction crossing village park north south east west ' +
    'sandton rosebank fourways braamfontein melville menlyn centurion midrand randburg soweto umhlanga ' +
    'durban pretoria jhb joburg claremont bellville stellenbosch gqeberha polokwane ' +
    'subject from order receipt invoice subtotal delivery vat dear hello thank')
    .split(' ')
);

/** Remove every piece of personal or exact information from a text. */
export function scrubPII(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/https?:\/\/\S+|www\.\S+/g, ' ')
    .replace(/\S+@\S+\.\S+/g, ' ') // emails
    .replace(/(?:\+27|\b0)\s?\d{2}\s?\d{3}\s?\d{4}\b/g, ' ') // SA phone numbers
    .replace(/(?:a\/c|acc(?:ount)?|card|cheq|savs|crd)\s*(?:no\.?|ending(?:\s*in)?)?\s*[.*x#]*\s*\d+/g, ' ') // account / card refs
    .replace(/[.*x#]{2,}\s*\d{2,}/g, ' ') // ..1234, **1234
    .replace(/\b(?:ref(?:erence)?|id|auth|trx|txn)\s*[:#]?\s*[a-z0-9-]*\d[a-z0-9-]*/g, ' ') // reference codes
    .replace(/(?:zar|\br)\s?-?\s?\d[\d ,.]*/g, ' ') // currency amounts
    .replace(/\b[a-z]*\d[a-z\d]*\b/g, ' ') // any token containing a digit
    .replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/g, ' ') // month names
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(scrubbed) {
  return scrubbed.split(' ').filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

/** Fracture a token into overlapping character shards and sub-tokens. */
export function fractureToken(token) {
  const shards = [];
  const padded = `^${token}$`;
  for (let i = 0; i + 3 <= padded.length; i++) shards.push(`g:${padded.slice(i, i + 3)}`);
  if (token.length >= 4) {
    shards.push(`p:${token.slice(0, 4)}`);
    shards.push(`s:${token.slice(-4)}`);
  }
  return shards;
}

/** 32-bit FNV-1a. */
export function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export const bucketOf = (salt, shard) => fnv1a(`${salt}␟${shard}`) % NUM_BUCKETS;

export function amountTier(amount) {
  const a = Math.abs(Number(amount) || 0);
  if (a < 100) return 'T1';
  if (a < 500) return 'T2';
  if (a < 2000) return 'T3';
  return 'T4';
}

export function timeBuckets(iso) {
  const d = new Date(iso || Date.now());
  const day = d.getDay();
  const h = d.getHours();
  const week = day === 0 || day === 6 ? 'WKND' : 'WKDY';
  const block = h >= 5 && h < 12 ? 'MORN' : h >= 12 && h < 17 ? 'AFT' : h >= 17 && h < 22 ? 'EVE' : 'NIGHT';
  return [week, block];
}

/**
 * Turn a transaction into anonymized features: bucket indexes + coarse meta tags.
 * Nothing in the result can be mapped back to the original text.
 */
export function extractFeatures(salt, { merchant = '', raw_text = '', amount = 0, occurred_at } = {}) {
  // The merchant's first word is usually the brand ("Engen" in "Engen Fourways"),
  // the strongest signal, so it counts three times. Suburbs and SMS text count once.
  const merchantTokens = tokenize(scrubPII(merchant));
  const brand = merchantTokens.slice(0, 1);
  const tokens = [...brand, ...brand, ...merchantTokens, ...tokenize(scrubPII(raw_text))];
  // Every token gets the same total weight however long it is, so a short brand
  // like "KFC" is not drowned out by a long suburb like "Braamfontein".
  const buckets = [];
  const weights = [];
  for (const t of tokens) {
    const shards = fractureToken(t);
    for (const s of shards) {
      // Each shard is spread over PROBES salted buckets (like a count-min sketch).
      // This averages out random bucket collisions without storing anything readable.
      for (let k = 0; k < PROBES; k++) {
        buckets.push(bucketOf(salt, `${k}:${s}`));
        weights.push(1 / (shards.length * PROBES));
      }
    }
  }
  const meta = [amountTier(amount), ...timeBuckets(occurred_at)];
  return { buckets, weights, meta };
}

function randomSalt() {
  const bytes = new Uint8Array(16);
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (c && c.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

const emptyClass = () => ({ docs: 0, total: 0, buckets: new Array(NUM_BUCKETS).fill(0), meta: Object.fromEntries(META_KEYS.map((k) => [k, 0])) });

export function createModel(salt = randomSalt()) {
  return { version: MODEL_VERSION, salt, numBuckets: NUM_BUCKETS, totalDocs: 0, userExamples: 0, classes: {} };
}

/**
 * Incrementally (un)learn one example. weight = -1 removes a previous label
 * (used when the user corrects a category). Returns a NEW model object.
 */
export function partialFit(model, example, label, weight = 1, { countAsUser = true } = {}) {
  if (!label) return model;
  const next = { ...model, classes: { ...model.classes } };
  const cls = next.classes[label]
    ? { ...next.classes[label], buckets: next.classes[label].buckets.slice(), meta: { ...next.classes[label].meta } }
    : emptyClass();
  const { buckets, weights, meta } = extractFeatures(model.salt, example);
  let added = 0;
  buckets.forEach((b, i) => {
    const w = weight * weights[i];
    cls.buckets[b] = round4(Math.max(0, cls.buckets[b] + w));
    added += w;
  });
  cls.total = round4(Math.max(0, cls.total + added));
  for (const m of meta) cls.meta[m] = Math.max(0, (cls.meta[m] || 0) + weight);
  cls.docs = Math.max(0, cls.docs + weight);
  next.classes[label] = cls;
  next.totalDocs = Math.max(0, next.totalDocs + weight);
  if (countAsUser) next.userExamples = Math.max(0, (next.userExamples || 0) + weight);
  return next;
}

/**
 * Predict a category. Only classes listed in `labels` (current categories) are scored.
 * @returns {{label:string|null, confidence:number, scores:Record<string,number>}}
 */
export function predict(model, example, labels) {
  const classes = (labels || Object.keys(model.classes)).filter(Boolean);
  if (!classes.length) return { label: null, confidence: 0, scores: {} };
  const { buckets, weights, meta } = extractFeatures(model.salt, example);
  if (!buckets.length) return { label: null, confidence: 0, scores: {} };
  const tokenWeight = weights.reduce((a, w) => a + w, 0);
  const totalDocs = classes.reduce((s, c) => s + (model.classes[c]?.docs || 0), 0);
  const logs = {};
  for (const c of classes) {
    const cls = model.classes[c] || emptyClass();
    let lp = Math.log((cls.docs + ALPHA) / (totalDocs + ALPHA * classes.length));
    const denom = cls.total + ALPHA_TEXT * NUM_BUCKETS;
    let text = 0;
    buckets.forEach((b, i) => (text += weights[i] * Math.log((cls.buckets[b] + ALPHA_TEXT) / denom)));
    lp += text * Math.min(1, EFFECTIVE_FEATURES / tokenWeight);
    const metaTotal = META_KEYS.reduce((s, k) => s + (cls.meta[k] || 0), 0);
    for (const m of meta) lp += META_WEIGHT * Math.log(((cls.meta[m] || 0) + ALPHA) / (metaTotal + ALPHA * META_KEYS.length));
    logs[c] = lp;
  }
  const max = Math.max(...Object.values(logs));
  let sum = 0;
  const scores = {};
  for (const c of classes) sum += scores[c] = Math.exp(logs[c] - max);
  let best = null;
  for (const c of classes) {
    scores[c] /= sum;
    if (best === null || scores[c] > scores[best]) best = c;
  }
  return { label: best, confidence: Math.round(scores[best] * 1000) / 1000, scores };
}

// Baseline examples for common South African spending. They are hashed into
// buckets on first launch exactly like user data, so no plaintext is stored.
export const BASELINE = {
  Groceries: ['checkers', 'checkers sixty60', 'sixty60', 'shoprite', 'pick n pay', 'pnp', 'woolworths food', 'woolworths dash', 'woolies food', 'spar', 'superspar', 'food lover market', 'boxer', 'usave', 'makro food', 'ok foods', 'fruit veg city'],
  Transport: ['uber', 'uber trip', 'bolt', 'engen', 'shell', 'sasol', 'bp garage', 'caltex', 'astron energy', 'total energies', 'gautrain', 'myciti', 'putco', 'taxi', 'e-toll sanral', 'parking'],
  'Eating out': ['nandos', 'kfc', 'mcdonalds', 'steers', 'debonairs pizza', 'wimpy', 'spur steak ranch', 'ocean basket', 'mugg bean', 'vida caffe', 'starbucks', 'burger king', 'roman pizza', 'fishaways', 'mr delivery', 'mr d', 'uber eats', 'restaurant'],
  Bills: ['eskom', 'prepaid electricity', 'city power', 'city of johannesburg', 'city of cape town', 'municipality', 'vodacom', 'mtn', 'telkom', 'cell c', 'rain', 'rain mobile', 'afrihost', 'insurance', 'outsurance', 'discovery health', 'rent', 'debit order', 'school fees', 'icloud'],
  Entertainment: ['netflix', 'showmax', 'dstv', 'spotify', 'apple music', 'apple services', 'youtube', 'youtube premium', 'google play', 'ster kinekor', 'nu metro', 'computicket', 'playstation', 'xbox', 'steam games', 'disney plus', 'ticketpro'],
  Health: ['dis-chem', 'dischem', 'clicks', 'medirite', 'pharmacy', 'doctor', 'dentist', 'optometrist', 'spec savers', 'virgin active', 'planet fitness', 'hospital', 'pathcare', 'lancet'],
  Shopping: ['takealot', 'mr price', 'edgars', 'pep', 'ackermans', 'truworths', 'foschini', 'superbalist', 'shein', 'game store', 'makro', 'builders warehouse', 'cna', 'incredible connection', 'h&m', 'zara', 'amazon', 'apple store'],
  Savings: ['savings pocket', 'tax free savings', 'easy equities', 'satrix', 'investment', 'unit trust', 'retirement annuity', 'transfer to savings', 'save'],
  Other: ['atm withdrawal', 'cash withdrawal', 'service fee', 'bank charges', 'donation', 'church', 'payshap', 'cash send'],
};

/** Fresh model with anonymized baseline priors already folded in. */
export function createSeededModel(salt) {
  let model = createModel(salt);
  for (const [label, phrases] of Object.entries(BASELINE)) {
    for (const p of phrases) model = partialFit(model, { merchant: p, raw_text: '', amount: 0 }, label, BASELINE_WEIGHT, { countAsUser: false });
  }
  // baseline meta should not bias amount/time, so clear it
  for (const c of Object.values(model.classes)) for (const k of META_KEYS) c.meta[k] = 0;
  model.seeded = true;
  return model;
}

/** Numbers shown on the "ML Brain" screen. */
export function modelStats(model) {
  const used = new Set();
  let counts = 0;
  for (const c of Object.values(model.classes)) {
    c.buckets.forEach((n, i) => {
      if (n > 0) used.add(i);
      counts += n;
    });
  }
  const json = JSON.stringify(model);
  return {
    classes: Object.keys(model.classes).length,
    bucketsUsed: used.size,
    numBuckets: NUM_BUCKETS,
    userExamples: model.userExamples || 0,
    totalCounts: Math.round(counts),
    sizeBytes: json.length,
  };
}

/** Rename or delete a class (when a category is renamed/deleted). */
export function renameClass(model, from, to) {
  if (!model.classes[from]) return model;
  const classes = { ...model.classes };
  if (to) classes[to] = classes[from];
  delete classes[from];
  return { ...model, classes };
}
