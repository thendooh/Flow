// Zero-dependency, 100% on-device PDF text & table-row extractor.
// Uses native DecompressionStream / CompressionStream (iOS Safari 16.4+, Chrome, Firefox, Node 22).
// Handles FlateDecode, PNG predictors, PDF 1.5+ ObjStm, ToUnicode CMaps (bfchar/bfrange),
// WinAnsi/literal/hex strings, nested Pages trees, and coordinate-based row reconstruction.

const WIN_ANSI_HIGH = {
  0x80: '\u20ac', 0x82: '\u201a', 0x83: '\u0192', 0x84: '\u201e', 0x85: '\u2026', 0x86: '\u2020',
  0x87: '\u2021', 0x88: '\u02c6', 0x89: '\u2030', 0x8a: '\u0160', 0x8b: '\u2039', 0x8c: '\u0152',
  0x8e: '\u017d', 0x91: '\u2018', 0x92: '\u2019', 0x93: '\u201c', 0x94: '\u201d', 0x95: '\u2022',
  0x96: '\u2013', 0x97: '\u2014', 0x98: '\u02dc', 0x99: '\u2122', 0x9a: '\u0161', 0x9b: '\u203a',
  0x9c: '\u0153', 0x9e: '\u017e', 0x9f: '\u0178',
};

function toUint8(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  return new Uint8Array(0);
}

function bytesToLatin1(bytes) {
  const CHUNK = 0x8000;
  let out = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return out;
}

function latin1ToBytes(str) {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}

/** Check whether the first 1024 bytes contain the %PDF- header. */
export function isPdfBytes(input) {
  const bytes = toUint8(input);
  if (bytes.length < 5) return false;
  const head = bytesToLatin1(bytes.subarray(0, Math.min(1024, bytes.length)));
  return head.includes('%PDF-');
}

async function inflateBytes(data, format = 'deflate') {
  const ds = new DecompressionStream(format);
  const writer = ds.writable.getWriter();
  const writePromise = writer.write(data).then(() => writer.close());
  const reader = ds.readable.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  await writePromise;
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

async function deflateBytes(data, format = 'deflate') {
  const cs = new CompressionStream(format);
  const writer = cs.writable.getWriter();
  const writePromise = writer.write(data).then(() => writer.close());
  const reader = cs.readable.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  await writePromise;
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function unfilterPngPredictor(data, columns, bytesPerPixel = 1) {
  const rowBytes = columns * bytesPerPixel;
  const stride = rowBytes + 1;
  if (rowBytes <= 0 || data.length % stride !== 0) return data;
  const rows = data.length / stride;
  const out = new Uint8Array(rows * rowBytes);
  for (let r = 0; r < rows; r++) {
    const filter = data[r * stride];
    const srcOff = r * stride + 1;
    const dstOff = r * rowBytes;
    const prevOff = dstOff - rowBytes;
    for (let i = 0; i < rowBytes; i++) {
      const raw = data[srcOff + i];
      const left = i >= bytesPerPixel ? out[dstOff + i - bytesPerPixel] : 0;
      const up = r > 0 ? out[prevOff + i] : 0;
      const upLeft = r > 0 && i >= bytesPerPixel ? out[prevOff + i - bytesPerPixel] : 0;
      let val = raw;
      if (filter === 1) val = (raw + left) & 0xff;
      else if (filter === 2) val = (raw + up) & 0xff;
      else if (filter === 3) val = (raw + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) val = (raw + paeth(left, up, upLeft)) & 0xff;
      out[dstOff + i] = val;
    }
  }
  return out;
}

function decodeAsciiHex(bytes) {
  const s = bytesToLatin1(bytes).replace(/[^0-9A-Fa-f]/g, '');
  const padded = s.length % 2 === 1 ? s + '0' : s;
  const out = new Uint8Array(padded.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(padded.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function getFilters(dictStr) {
  const arr = /\/Filter\s*\[([^\]]+)\]/.exec(dictStr);
  if (arr) return (arr[1].match(/\/[A-Za-z0-9]+/g) || []).map((f) => f.slice(1));
  const single = /\/Filter\s*\/([A-Za-z0-9]+)/.exec(dictStr);
  return single ? [single[1]] : [];
}

function getDecodeParms(dictStr) {
  const pred = /\/Predictor\s+(\d+)/.exec(dictStr);
  const cols = /\/Columns\s+(\d+)/.exec(dictStr);
  const colors = /\/Colors\s+(\d+)/.exec(dictStr);
  const bpc = /\/BitsPerComponent\s+(\d+)/.exec(dictStr);
  if (!pred) return null;
  return {
    predictor: parseInt(pred[1], 10),
    columns: cols ? parseInt(cols[1], 10) : 1,
    bytesPerPixel: Math.max(1, Math.ceil(((colors ? parseInt(colors[1], 10) : 1) * (bpc ? parseInt(bpc[1], 10) : 8)) / 8)),
  };
}

async function decodeStream(obj) {
  if (!obj?.streamBytes) return null;
  let data = obj.streamBytes;
  const filters = getFilters(obj.dict);
  for (const f of filters) {
    if (f === 'FlateDecode' || f === 'Fl') {
      try {
        data = await inflateBytes(data, 'deflate');
      } catch {
        try {
          data = await inflateBytes(data, 'deflate-raw');
        } catch {
          return null;
        }
      }
      const parms = getDecodeParms(obj.dict);
      if (parms && parms.predictor >= 10 && parms.columns > 0) {
        data = unfilterPngPredictor(data, parms.columns, parms.bytesPerPixel);
      }
    } else if (f === 'ASCIIHexDecode' || f === 'AHx') {
      data = decodeAsciiHex(data);
    }
  }
  return data;
}

/** Find matching closing '>>' starting at the opening '<<'. */
function findDictEnd(str, start) {
  let depth = 0;
  let i = start;
  while (i < str.length) {
    const ch = str[i];
    if (ch === '%') {
      while (i < str.length && str[i] !== '\n' && str[i] !== '\r') i++;
      continue;
    }
    if (ch === '(') {
      let p = 1;
      i++;
      while (i < str.length && p > 0) {
        if (str[i] === '\\') i += 2;
        else {
          if (str[i] === '(') p++;
          else if (str[i] === ')') p--;
          i++;
        }
      }
      continue;
    }
    if (ch === '<' && str[i + 1] === '<') {
      depth++;
      i += 2;
      continue;
    }
    if (ch === '>' && str[i + 1] === '>') {
      depth--;
      i += 2;
      if (depth === 0) return i;
      continue;
    }
    i++;
  }
  return -1;
}

/** Parse indirect objects (`<num> <gen> obj ... endobj`) preserving exact raw stream byte slices. */
function parseObjects(bytes, text) {
  const objects = new Map();
  const objRe = /(?:^|[\r\n\s])(\d+)\s+(\d+)\s+obj(?=[\s<\[\(\/%])/g;
  let m;
  while ((m = objRe.exec(text))) {
    const objNum = parseInt(m[1], 10);
    const bodyStart = m.index + m[0].length;
    // Skip leading whitespace
    let pos = bodyStart;
    while (pos < text.length && /\s/.test(text[pos])) pos++;

    let dict = '';
    let dictEnd = pos;
    if (text[pos] === '<' && text[pos + 1] === '<') {
      dictEnd = findDictEnd(text, pos);
      if (dictEnd > pos) dict = text.slice(pos, dictEnd);
      else dictEnd = pos;
    }

    // Check for stream right after dict
    let afterDict = dictEnd;
    while (afterDict < text.length && (text[afterDict] === ' ' || text[afterDict] === '\t' || text[afterDict] === '\r' || text[afterDict] === '\n')) {
      afterDict++;
    }

    if (dict && text.startsWith('stream', afterDict)) {
      let sStart = afterDict + 6;
      if (text[sStart] === '\r' && text[sStart + 1] === '\n') sStart += 2;
      else if (text[sStart] === '\n' || text[sStart] === '\r') sStart += 1;

      let sEnd = -1;
      const lenMatch = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict);
      if (lenMatch) {
        const len = parseInt(lenMatch[1], 10);
        const candidate = sStart + len;
        if (candidate <= text.length) {
          const tail = text.slice(candidate, Math.min(text.length, candidate + 16));
          if (/^\s*endstream/.test(tail)) sEnd = candidate;
        }
      }
      if (sEnd === -1) {
        const esIdx = text.indexOf('endstream', sStart);
        if (esIdx > -1) {
          sEnd = esIdx;
          if (sEnd >= 2 && text[sEnd - 2] === '\r' && text[sEnd - 1] === '\n') sEnd -= 2;
          else if (sEnd >= 1 && (text[sEnd - 1] === '\n' || text[sEnd - 1] === '\r')) sEnd -= 1;
        }
      }
      if (sEnd >= sStart) {
        const endObjIdx = text.indexOf('endobj', sEnd);
        objects.set(objNum, { num: objNum, dict, body: dict, streamBytes: bytes.subarray(sStart, sEnd) });
        if (endObjIdx > -1) objRe.lastIndex = endObjIdx + 6;
        continue;
      }
    }

    const endObjIdx = text.indexOf('endobj', dictEnd);
    if (endObjIdx === -1) continue;
    const body = text.slice(pos, endObjIdx).trim();
    objects.set(objNum, { num: objNum, dict: dict || (body.startsWith('<<') ? body : ''), body, streamBytes: null });
    objRe.lastIndex = endObjIdx + 6;
  }
  return objects;
}

/** Unpack PDF 1.5+ compressed object streams (`/Type /ObjStm`). */
async function unpackObjectStreams(objects) {
  const objStms = [];
  for (const obj of objects.values()) {
    if (obj.streamBytes && /\/Type\s*\/ObjStm\b/.test(obj.dict)) objStms.push(obj);
  }
  for (const stm of objStms) {
    const nMatch = /\/N\s+(\d+)/.exec(stm.dict);
    const firstMatch = /\/First\s+(\d+)/.exec(stm.dict);
    if (!nMatch || !firstMatch) continue;
    const count = parseInt(nMatch[1], 10);
    const first = parseInt(firstMatch[1], 10);
    const raw = await decodeStream(stm);
    if (!raw || first >= raw.length) continue;
    const decoded = bytesToLatin1(raw);
    const headerNums = decoded.slice(0, first).trim().split(/\s+/).map((x) => parseInt(x, 10));
    const entries = [];
    for (let i = 0; i + 1 < headerNums.length && entries.length < count; i += 2) {
      entries.push({ num: headerNums[i], off: headerNums[i + 1] });
    }
    for (let i = 0; i < entries.length; i++) {
      const start = first + entries[i].off;
      const end = i + 1 < entries.length ? first + entries[i + 1].off : decoded.length;
      const body = decoded.slice(start, end).trim();
      if (!objects.has(entries[i].num)) {
        objects.set(entries[i].num, {
          num: entries[i].num,
          dict: body.startsWith('<<') ? body : '',
          body,
          streamBytes: null,
        });
      }
    }
  }
}

function decodeUtf16BeHex(hex) {
  let clean = hex.replace(/\s+/g, '');
  if (clean.length % 2 === 1) clean += '0';
  if (clean.length === 2) {
    const code = parseInt(clean, 16);
    return WIN_ANSI_HIGH[code] || String.fromCharCode(code);
  }
  let out = '';
  for (let i = 0; i + 3 < clean.length; i += 4) {
    const code = parseInt(clean.slice(i, i + 4), 16);
    out += String.fromCharCode(code);
  }
  return out;
}

/** Parse a /ToUnicode CMap stream into { map: Map<hexLower, string>, codeLengths: number[] }. */
function parseToUnicodeCMap(cmapText) {
  const map = new Map();
  const lengths = new Set();

  const addEntry = (srcHex, dstStr) => {
    const key = srcHex.toLowerCase();
    map.set(key, dstStr);
    lengths.add(key.length);
  };

  // beginbfchar ... endbfchar
  const bfcharRe = /beginbfchar([\s\S]*?)endbfchar/g;
  let m;
  while ((m = bfcharRe.exec(cmapText))) {
    const pairRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let p;
    while ((p = pairRe.exec(m[1]))) {
      addEntry(p[1], decodeUtf16BeHex(p[2]));
    }
  }

  // beginbfrange ... endbfrange
  const bfrangeRe = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = bfrangeRe.exec(cmapText))) {
    const block = m[1];
    // Form 1: <start> <end> <dstStart>
    const rangeRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]+)>|\[([\s\S]*?)\])/g;
    let r;
    while ((r = rangeRe.exec(block))) {
      const srcLen = r[1].length;
      const start = parseInt(r[1], 16);
      const end = parseInt(r[2], 16);
      if (end < start || end - start > 4096) continue;
      if (r[3]) {
        const dstLen = r[3].length;
        let dstCode = parseInt(r[3], 16);
        for (let c = start; c <= end; c++) {
          const sHex = c.toString(16).padStart(srcLen, '0');
          const dHex = dstCode.toString(16).padStart(dstLen, '0');
          addEntry(sHex, decodeUtf16BeHex(dHex));
          dstCode++;
        }
      } else if (r[4]) {
        const arrHex = [...r[4].matchAll(/<([0-9A-Fa-f]+)>/g)].map((x) => x[1]);
        for (let i = 0; i < arrHex.length && start + i <= end; i++) {
          const sHex = (start + i).toString(16).padStart(srcLen, '0');
          addEntry(sHex, decodeUtf16BeHex(arrHex[i]));
        }
      }
    }
  }

  return {
    map,
    codeLengths: [...lengths].sort((a, b) => b - a),
  };
}

function decodeStringWithCMap(rawStr, cmap, isHex) {
  if (cmap && cmap.map.size > 0) {
    const hex = isHex
      ? rawStr.replace(/\s+/g, '').toLowerCase()
      : Array.from(rawStr, (ch) => (ch.charCodeAt(0) & 0xff).toString(16).padStart(2, '0')).join('');
    let out = '';
    let i = 0;
    while (i < hex.length) {
      let matched = false;
      for (const len of cmap.codeLengths) {
        if (i + len <= hex.length) {
          const slice = hex.slice(i, i + len);
          if (cmap.map.has(slice)) {
            out += cmap.map.get(slice);
            i += len;
            matched = true;
            break;
          }
        }
      }
      if (!matched) {
        if (i + 4 <= hex.length) {
          const code = parseInt(hex.slice(i, i + 4), 16);
          out += code >= 0x20 && code <= 0x7e ? String.fromCharCode(code) : '';
          i += 4;
        } else if (i + 2 <= hex.length) {
          const code = parseInt(hex.slice(i, i + 2), 16);
          out += code >= 0x20 ? (WIN_ANSI_HIGH[code] || String.fromCharCode(code)) : '';
          i += 2;
        } else {
          break;
        }
      }
    }
    return out;
  }

  if (isHex) {
    const clean = rawStr.replace(/\s+/g, '');
    const padded = clean.length % 2 === 1 ? clean + '0' : clean;
    // Detect UTF-16BE BOM (FEFF)
    if (padded.toLowerCase().startsWith('feff')) return decodeUtf16BeHex(padded.slice(4));
    let out = '';
    for (let i = 0; i + 1 < padded.length; i += 2) {
      const code = parseInt(padded.slice(i, i + 2), 16);
      out += WIN_ANSI_HIGH[code] || String.fromCharCode(code);
    }
    return out;
  }

  let out = '';
  for (let i = 0; i < rawStr.length; i++) {
    const code = rawStr.charCodeAt(i) & 0xff;
    out += WIN_ANSI_HIGH[code] || String.fromCharCode(code);
  }
  return out;
}

function parseDictSub(dictStr, key) {
  const re = new RegExp(`\\/${key}\\s*(<<|\\d+\\s+\\d+\\s+R)`);
  const m = re.exec(dictStr);
  if (!m) return null;
  if (m[1] === '<<') {
    const start = m.index + m[0].length - 2;
    const end = findDictEnd(dictStr, start);
    return end > start ? { inline: dictStr.slice(start, end) } : null;
  }
  const ref = /^(\d+)/.exec(m[1]);
  return ref ? { ref: parseInt(ref[1], 10) } : null;
}

function resolveDictStr(objects, sub) {
  if (!sub) return '';
  if (sub.inline) return sub.inline;
  if (sub.ref) return objects.get(sub.ref)?.dict || objects.get(sub.ref)?.body || '';
  return '';
}

/** Collect font name -> ToUnicode CMap mappings from a Resources dict. */
async function collectFontCMaps(objects, resourcesDict, cache) {
  const fonts = new Map();
  if (!resourcesDict) return fonts;
  const fontSub = parseDictSub(resourcesDict, 'Font');
  const fontDict = resolveDictStr(objects, fontSub);
  if (!fontDict) return fonts;

  const entryRe = /\/([^\s\/<>\[\]()]+)\s+(\d+)\s+\d+\s+R/g;
  let m;
  while ((m = entryRe.exec(fontDict))) {
    const fontName = m[1];
    const fontObjNum = parseInt(m[2], 10);
    if (cache.has(fontObjNum)) {
      fonts.set(fontName, cache.get(fontObjNum));
      continue;
    }
    const fontObj = objects.get(fontObjNum);
    let cmap = null;
    if (fontObj) {
      const tuRef = /\/ToUnicode\s+(\d+)\s+\d+\s+R/.exec(fontObj.dict);
      if (tuRef) {
        const tuObj = objects.get(parseInt(tuRef[1], 10));
        if (tuObj) {
          const decoded = await decodeStream(tuObj);
          if (decoded) cmap = parseToUnicodeCMap(bytesToLatin1(decoded));
        }
      }
    }
    cache.set(fontObjNum, cmap);
    if (cmap) fonts.set(fontName, cmap);
  }
  return fonts;
}

/** Merge all CMaps from a map into one fallback CMap. */
function mergeCMaps(cmapList) {
  const map = new Map();
  const lengths = new Set();
  for (const cm of cmapList) {
    if (!cm) continue;
    for (const [k, v] of cm.map) {
      if (!map.has(k)) {
        map.set(k, v);
        lengths.add(k.length);
      }
    }
  }
  return map.size ? { map, codeLengths: [...lengths].sort((a, b) => b - a) } : null;
}

/** Walk the /Pages tree in order, inheriting /Resources when child pages omit it. */
function collectPages(objects) {
  const pages = [];
  const visited = new Set();

  const walk = (objNum, inheritedResources = '') => {
    if (visited.has(objNum)) return;
    visited.add(objNum);
    const obj = objects.get(objNum);
    if (!obj) return;
    const dict = obj.dict || obj.body || '';
    const resSub = parseDictSub(dict, 'Resources');
    const resources = resSub ? resolveDictStr(objects, resSub) : inheritedResources;

    if (/\/Type\s*\/Pages\b/.test(dict) || /\/Kids\s*\[/.test(dict)) {
      const kidsMatch = /\/Kids\s*\[([^\]]+)\]/.exec(dict);
      if (kidsMatch) {
        const refRe = /(\d+)\s+\d+\s+R/g;
        let r;
        while ((r = refRe.exec(kidsMatch[1]))) walk(parseInt(r[1], 10), resources);
      }
    } else if (/\/Type\s*\/Page\b/.test(dict)) {
      pages.push({ obj, dict, resources });
    }
  };

  for (const obj of objects.values()) {
    if (/\/Type\s*\/Catalog\b/.test(obj.dict)) {
      const pRef = /\/Pages\s+(\d+)\s+\d+\s+R/.exec(obj.dict);
      if (pRef) {
        walk(parseInt(pRef[1], 10));
        break;
      }
    }
  }
  if (!pages.length) {
    for (const obj of objects.values()) {
      if (/\/Type\s*\/Page\b(?!s)/.test(obj.dict)) {
        const resSub = parseDictSub(obj.dict, 'Resources');
        pages.push({ obj, dict: obj.dict, resources: resolveDictStr(objects, resSub) });
      }
    }
  }
  return pages;
}

async function getPageContentText(objects, pageDict) {
  const singleRef = /\/Contents\s+(\d+)\s+\d+\s+R/.exec(pageDict);
  const arrMatch = /\/Contents\s*\[([^\]]+)\]/.exec(pageDict);
  const refs = [];
  if (arrMatch) {
    const rRe = /(\d+)\s+\d+\s+R/g;
    let m;
    while ((m = rRe.exec(arrMatch[1]))) refs.push(parseInt(m[1], 10));
  } else if (singleRef) {
    refs.push(parseInt(singleRef[1], 10));
  }
  let combined = '';
  for (const ref of refs) {
    const stmObj = objects.get(ref);
    if (!stmObj) continue;
    const raw = await decodeStream(stmObj);
    if (raw) combined += bytesToLatin1(raw) + '\n';
  }
  return combined;
}

function readLiteralString(src, startIdx) {
  let i = startIdx + 1;
  let depth = 1;
  let out = '';
  while (i < src.length && depth > 0) {
    const ch = src[i];
    if (ch === '\\') {
      i++;
      if (i >= src.length) break;
      const esc = src[i];
      if (esc === 'n') { out += '\n'; i++; }
      else if (esc === 'r') { out += '\r'; i++; }
      else if (esc === 't') { out += '\t'; i++; }
      else if (esc === 'b') { out += '\b'; i++; }
      else if (esc === 'f') { out += '\f'; i++; }
      else if (esc === '\r') { i++; if (src[i] === '\n') i++; }
      else if (esc === '\n') { i++; }
      else if (esc >= '0' && esc <= '7') {
        let oct = esc;
        if (i + 1 < src.length && src[i + 1] >= '0' && src[i + 1] <= '7') oct += src[++i];
        if (i + 1 < src.length && src[i + 1] >= '0' && src[i + 1] <= '7') oct += src[++i];
        out += String.fromCharCode(parseInt(oct, 8) & 0xff);
        i++;
      } else {
        out += esc;
        i++;
      }
    } else if (ch === '(') {
      depth++;
      out += ch;
      i++;
    } else if (ch === ')') {
      depth--;
      if (depth > 0) out += ch;
      i++;
    } else {
      out += ch;
      i++;
    }
  }
  return { value: out, next: i };
}

function tokenizeContent(src) {
  const tokens = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === '\f' || ch === '\0') {
      i++;
      continue;
    }
    if (ch === '%') {
      while (i < n && src[i] !== '\n' && src[i] !== '\r') i++;
      continue;
    }
    if (ch === '(') {
      const s = readLiteralString(src, i);
      tokens.push({ t: 'str', v: s.value, hex: false });
      i = s.next;
      continue;
    }
    if (ch === '<') {
      if (src[i + 1] === '<') {
        const end = findDictEnd(src, i);
        i = end > i ? end : i + 2;
        continue;
      }
      const end = src.indexOf('>', i + 1);
      if (end === -1) break;
      tokens.push({ t: 'str', v: src.slice(i + 1, end), hex: true });
      i = end + 1;
      continue;
    }
    if (ch === '[') {
      tokens.push({ t: 'arrStart' });
      i++;
      continue;
    }
    if (ch === ']') {
      tokens.push({ t: 'arrEnd' });
      i++;
      continue;
    }
    if (ch === '/') {
      let j = i + 1;
      while (j < n && !/[\s<>\[\]()\/%]/.test(src[j])) j++;
      tokens.push({ t: 'name', v: src.slice(i + 1, j) });
      i = j;
      continue;
    }
    let j = i;
    while (j < n && !/[\s<>\[\]()\/%]/.test(src[j])) j++;
    const word = src.slice(i, j);
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(word)) tokens.push({ t: 'num', v: parseFloat(word) });
    else tokens.push({ t: 'op', v: word });
    i = j;
  }
  return tokens;
}

function mulMatrix(m1, m2) {
  return [
    m1[0] * m2[0] + m1[1] * m2[2],
    m1[0] * m2[1] + m1[1] * m2[3],
    m1[2] * m2[0] + m1[3] * m2[2],
    m1[2] * m2[1] + m1[3] * m2[3],
    m1[4] * m2[0] + m1[5] * m2[2] + m2[4],
    m1[4] * m2[1] + m1[5] * m2[3] + m2[5],
  ];
}

function extractPageLines(contentSrc, fontCMaps, fallbackCMap) {
  const tokens = tokenizeContent(contentSrc);
  const fragments = [];
  const stack = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  let tm = [1, 0, 0, 1, 0, 0];
  let tlm = [1, 0, 0, 1, 0, 0];
  let fontName = '';
  let fontSize = 10;
  let leading = 12;
  let operands = [];
  let inArray = false;
  let arrItems = [];

  const emitText = (text) => {
    if (!text) return;
    const cleaned = text.replace(/\u0000/g, '').replace(/\u00a0/g, ' ');
    if (!cleaned.trim()) return;
    const pos = mulMatrix(tm, ctm);
    const scaleY = Math.hypot(pos[2], pos[3]) || 1;
    const effFontSize = Math.max(4, Math.abs(fontSize * scaleY));
    fragments.push({
      x: pos[4],
      y: pos[5],
      text: cleaned,
      fontSize: effFontSize,
    });
    // Advance text cursor approximately so subsequent fragments stay ordered
    const approxWidth = cleaned.length * fontSize * 0.48;
    tm = mulMatrix([1, 0, 0, 1, approxWidth, 0], tm);
  };

  const activeCMap = () => fontCMaps.get(fontName) || fallbackCMap;

  for (const tok of tokens) {
    if (tok.t === 'arrStart') {
      inArray = true;
      arrItems = [];
      continue;
    }
    if (tok.t === 'arrEnd') {
      inArray = false;
      operands.push({ t: 'arr', v: arrItems });
      continue;
    }
    if (inArray) {
      arrItems.push(tok);
      continue;
    }
    if (tok.t !== 'op') {
      operands.push(tok);
      continue;
    }

    const op = tok.v;
    if (op === 'q') {
      stack.push({ ctm: ctm.slice(), fontName, fontSize, leading });
    } else if (op === 'Q') {
      const prev = stack.pop();
      if (prev) {
        ctm = prev.ctm;
        fontName = prev.fontName;
        fontSize = prev.fontSize;
        leading = prev.leading;
      }
    } else if (op === 'cm' && operands.length >= 6) {
      const m = operands.slice(-6).map((x) => x.v);
      if (m.every((v) => typeof v === 'number')) ctm = mulMatrix(m, ctm);
    } else if (op === 'BT') {
      tm = [1, 0, 0, 1, 0, 0];
      tlm = [1, 0, 0, 1, 0, 0];
    } else if (op === 'ET') {
      // end text block
    } else if (op === 'Tf' && operands.length >= 2) {
      const fn = operands[operands.length - 2];
      const fs = operands[operands.length - 1];
      if (fn.t === 'name') fontName = fn.v;
      if (fs.t === 'num' && fs.v > 0) fontSize = fs.v;
    } else if (op === 'TL' && operands.length >= 1) {
      const l = operands[operands.length - 1];
      if (l.t === 'num') leading = l.v;
    } else if (op === 'Tm' && operands.length >= 6) {
      const m = operands.slice(-6).map((x) => x.v);
      if (m.every((v) => typeof v === 'number')) {
        tm = m.slice();
        tlm = m.slice();
      }
    } else if (op === 'Td' && operands.length >= 2) {
      const tx = operands[operands.length - 2].v || 0;
      const ty = operands[operands.length - 1].v || 0;
      tlm = mulMatrix([1, 0, 0, 1, tx, ty], tlm);
      tm = tlm.slice();
    } else if (op === 'TD' && operands.length >= 2) {
      const tx = operands[operands.length - 2].v || 0;
      const ty = operands[operands.length - 1].v || 0;
      leading = -ty;
      tlm = mulMatrix([1, 0, 0, 1, tx, ty], tlm);
      tm = tlm.slice();
    } else if (op === 'T*') {
      tlm = mulMatrix([1, 0, 0, 1, 0, -leading], tlm);
      tm = tlm.slice();
    } else if (op === 'Tj' && operands.length >= 1) {
      const s = operands[operands.length - 1];
      if (s.t === 'str') emitText(decodeStringWithCMap(s.v, activeCMap(), s.hex));
    } else if (op === 'TJ' && operands.length >= 1) {
      const arr = operands[operands.length - 1];
      if (arr.t === 'arr') {
        const cm = activeCMap();
        let buf = '';
        for (const item of arr.v) {
          if (item.t === 'str') buf += decodeStringWithCMap(item.v, cm, item.hex);
          else if (item.t === 'num' && item.v < -160) buf += ' ';
        }
        emitText(buf);
      }
    } else if (op === "'" && operands.length >= 1) {
      tlm = mulMatrix([1, 0, 0, 1, 0, -leading], tlm);
      tm = tlm.slice();
      const s = operands[operands.length - 1];
      if (s.t === 'str') emitText(decodeStringWithCMap(s.v, activeCMap(), s.hex));
    } else if (op === '"' && operands.length >= 3) {
      tlm = mulMatrix([1, 0, 0, 1, 0, -leading], tlm);
      tm = tlm.slice();
      const s = operands[operands.length - 1];
      if (s.t === 'str') emitText(decodeStringWithCMap(s.v, activeCMap(), s.hex));
    }

    operands = [];
  }

  // Group text fragments into rows by Y coordinate proximity
  const rows = [];
  for (const frag of fragments) {
    const tol = Math.max(2.5, frag.fontSize * 0.35);
    let row = rows.find((r) => Math.abs(r.y - frag.y) <= Math.max(tol, r.fontSize * 0.35));
    if (!row) {
      row = { y: frag.y, fontSize: frag.fontSize, items: [] };
      rows.push(row);
    }
    row.items.push(frag);
  }

  rows.sort((a, b) => b.y - a.y);
  return rows
    .map((row) => {
      row.items.sort((a, b) => a.x - b.x);
      let line = '';
      let prevEndX = null;
      for (const item of row.items) {
        const piece = item.text.trim();
        if (!piece) continue;
        if (prevEndX !== null) {
          const gap = item.x - prevEndX;
          if (gap > item.fontSize * 1.2) line += '  ';
          else if (!line.endsWith(' ') && gap > item.fontSize * 0.15) line += ' ';
        }
        line += piece;
        prevEndX = item.x + piece.length * item.fontSize * 0.48;
      }
      return line.trim();
    })
    .filter(Boolean);
}

/**
 * Extract structured text lines from a PDF byte buffer on-device.
 * @returns {Promise<{ok:boolean, reason?:'not-pdf'|'encrypted'|'no-text', pages:string[], text:string, pageCount:number}>}
 */
export async function extractPdfText(input) {
  const bytes = toUint8(input);
  if (!isPdfBytes(bytes)) return { ok: false, reason: 'not-pdf', pages: [], text: '', pageCount: 0 };

  const latin = bytesToLatin1(bytes);
  // Check trailer / catalog for encryption
  if (/\/Encrypt\s+(?:\d+\s+\d+\s+R|<<)/.test(latin)) {
    return { ok: false, reason: 'encrypted', pages: [], text: '', pageCount: 0 };
  }

  const objects = parseObjects(bytes, latin);
  await unpackObjectStreams(objects);

  const pageEntries = collectPages(objects);
  const cmapCache = new Map();
  const pageTexts = [];
  const allCMaps = [];

  // Pre-collect CMaps across pages for fallback
  const pageMaps = [];
  for (const p of pageEntries) {
    const fonts = await collectFontCMaps(objects, p.resources, cmapCache);
    pageMaps.push(fonts);
    for (const cm of fonts.values()) allCMaps.push(cm);
  }
  const fallbackCMap = mergeCMaps(allCMaps);

  for (let i = 0; i < pageEntries.length; i++) {
    const content = await getPageContentText(objects, pageEntries[i].dict);
    if (!content) continue;
    const lines = extractPageLines(content, pageMaps[i], fallbackCMap);
    if (lines.length) pageTexts.push(lines.join('\n'));
  }

  const fullText = pageTexts.join('\n\n').trim();
  const nonSpaceLen = fullText.replace(/\s+/g, '').length;
  if (nonSpaceLen < 10) {
    return { ok: false, reason: 'no-text', pages: [], text: '', pageCount: pageEntries.length };
  }
  return { ok: true, pages: pageTexts, text: fullText, pageCount: pageEntries.length };
}

function escapePdfString(s) {
  return String(s || '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Build a minimal, valid PDF 1.4 byte array from pages of text lines (optionally Flate-compressed).
 * Used for the in-app "Try sample SA PDF" button and unit tests.
 */
export async function buildSimplePdf(pagesLines, { compress = true } = {}) {
  const pages = pagesLines.length ? pagesLines : [[]];
  const objs = [];
  const addObj = (body, streamBytes = null) => {
    objs.push({ body, streamBytes });
    return objs.length;
  };

  const catalogNum = addObj('');
  const pagesNum = addObj('');
  const fontNum = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pageNums = [];

  for (const lines of pages) {
    let content = 'BT\n/F1 10 Tf\n14 TL\n36 780 Td\n';
    for (const line of lines) {
      content += `(${escapePdfString(line)}) Tj T*\n`;
    }
    content += 'ET\n';
    const raw = latin1ToBytes(content);
    const useCompress = compress && typeof CompressionStream === 'function';
    const stream = useCompress ? await deflateBytes(raw, 'deflate') : raw;
    const dict = useCompress
      ? `<< /Length ${stream.length} /Filter /FlateDecode >>`
      : `<< /Length ${stream.length} >>`;
    const contentNum = addObj(dict, stream);
    const pageNum = addObj(
      `<< /Type /Page /Parent ${pagesNum} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontNum} 0 R >> >> /Contents ${contentNum} 0 R >>`
    );
    pageNums.push(pageNum);
  }

  objs[catalogNum - 1].body = `<< /Type /Catalog /Pages ${pagesNum} 0 R >>`;
  objs[pagesNum - 1].body = `<< /Type /Pages /Kids [${pageNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageNums.length} >>`;

  const chunks = [];
  let offset = 0;
  const pushStr = (s) => {
    const b = latin1ToBytes(s);
    chunks.push(b);
    offset += b.length;
  };
  const pushBytes = (b) => {
    chunks.push(b);
    offset += b.length;
  };

  pushStr('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  const offsets = [0];
  for (let i = 0; i < objs.length; i++) {
    offsets.push(offset);
    pushStr(`${i + 1} 0 obj\n${objs[i].body}\n`);
    if (objs[i].streamBytes) {
      pushStr('stream\n');
      pushBytes(objs[i].streamBytes);
      pushStr('\nendstream\n');
    }
    pushStr('endobj\n');
  }

  const xrefPos = offset;
  pushStr(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= objs.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${objs.length + 1} /Root ${catalogNum} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  const out = new Uint8Array(offset);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}
