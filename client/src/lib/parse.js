// Reads client documents IN THE BROWSER. Nothing here uploads a file.
// Output rows: { type: 'bank'|'cc'|'gl', name, account, month, count, start, end, verified:false, status, glTx? }
import { last4 } from '../../../shared/counting.js';

export const fnv = (s) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
};

export function csv(s) {
  const out = []; let row = [], v = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') { if (q && s[i + 1] === '"') { v += '"'; i++; } else q = !q; }
    else if (!q && c === ',') { row.push(v); v = ''; }
    else if (!q && (c === '\n' || c === '\r')) {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(v); if (row.some((x) => x.trim())) out.push(row); row = []; v = '';
    } else v += c;
  }
  row.push(v); if (row.some((x) => x.trim())) out.push(row);
  return out;
}

const pad = (n) => String(n).padStart(2, '0');
/** Any date-ish value → YYYY-MM-DD, or '' if it isn't one. US order (MM/DD/YYYY) for slashed dates. */
export function isoDate(v) {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  if (typeof v === 'number' && v > 20000 && v < 80000) { // Excel serial day
    const d = new Date(Date.UTC(1899, 11, 30) + v * 864e5);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/);
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${pad(m[1])}-${pad(m[2])}`;
  m = s.match(/^(\d{4})(\d{2})(\d{2})/); // OFX 20260131
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  if (!/[a-z]{3}/i.test(s)) return '';
  const t = Date.parse(s);
  if (Number.isNaN(t)) return '';
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const norm = (x) => String(x ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const ALIASES = {
  date: ['date', 'transactiondate', 'postingdate', 'posteddate', 'txndate', 'postdate'],
  type: ['transactiontype', 'type', 'txntype'],
  number: ['num', 'number', 'no', 'transactionnumber', 'refno', 'reference', 'checkno'],
  name: ['name', 'payee', 'customer', 'vendor', 'description', 'memo', 'memodescription'],
  memo: ['description', 'memodescription', 'memo'],
  amount: ['amount', 'transactionamount'],
  account: ['distributionaccount', 'account', 'accountname', 'bankaccount', 'fullname'],
  status: ['status', 'categorizationstatus'],
};

/** Find the header row (best match in the first 40 rows) and the column of each field. */
export function detectColumns(rows) {
  let best = 0, score = -1;
  for (let i = 0; i < Math.min(40, rows.length); i++) {
    const h = rows[i].map(norm);
    const n = Object.values(ALIASES).filter((a) => a.some((x) => h.includes(x))).length;
    if (n > score) { score = n; best = i; }
  }
  const h = (rows[best] || []).map(norm);
  const map = { header: best };
  for (const [k, a] of Object.entries(ALIASES)) map[k] = a.map((x) => h.indexOf(x)).find((i) => i >= 0) ?? -1;
  return map;
}

const skipLine = /^(opening balance|closing balance|beginning balance|ending balance|previous balance|daily balance|sub\s*total|total)\b/i;

/**
 * QBO-style GL exports list the account as a section heading ("Checking 0463") with transactions under it,
 * or as a column. Both are handled: a row with no date sets the current account.
 */
export function toGL(rows, map, name) {
  if (map.date < 0 || map.type < 0) throw new Error('Could not find the Date and Transaction Type columns');
  const tx = new Map();
  const occurrences = new Map();
  let section = '';
  for (const r of rows.slice(map.header + 1)) {
    const date = isoDate(r[map.date]);
    if (!date) {
      const label = String(r.find((c) => String(c ?? '').trim()) ?? '').trim();
      if (label && !/^total\b/i.test(label)) section = label.replace(/^total for\s+/i, '');
      continue;
    }
    const type = String(r[map.type] ?? '').trim();
    if (!type) continue;
    const account = String((map.account >= 0 ? r[map.account] : '') || section).trim();
    const number = map.number >= 0 ? String(r[map.number] ?? '').trim() : '';
    const payee = map.name >= 0 ? String(r[map.name] ?? '').trim() : '';
    const memo = String(r[map.memo] ?? '').trim();
    const rawAmount = String(r[map.amount] ?? '').replace(/[^\d.+-]/g, '');
    const amount = rawAmount && Number.isFinite(Number(rawAmount)) ? Math.abs(Number(rawAmount)) : '';
    const signature = number ? [number, payee] : [payee, memo, amount];
    const base = JSON.stringify([date, type, ...signature]);
    const occurrenceKey = JSON.stringify([base, account]);
    const occurrence = number ? 0 : occurrences.get(occurrenceKey) || 0;
    if (!number) occurrences.set(occurrenceKey, occurrence + 1);
    const key = base + '|' + occurrence;
    if (!tx.has(key)) tx.set(key, { date, type, accts: new Set(), k: fnv(JSON.stringify([...signature, occurrence])) });
    if (account) tx.get(key).accts.add(account);
  }
  const glTx = [...tx.values()].map((t) => [t.date, t.type, [...t.accts].join(' | '), t.k]);
  if (!glTx.length) throw new Error('No GL transactions found');
  const dates = glTx.map((t) => t[0]).sort();
  return [{ type: 'gl', name, account: '', month: dates.at(-1).slice(0, 7), start: dates[0], end: dates.at(-1), count: glTx.length,
    glLines: glTx.length, glTx, verified: false, status: `${glTx.length} GL transactions read – check and verify` }];
}

/** Bank / card export (CSV or Excel): one row per account per month. */
export function toStatements(rows, map, type, name) {
  if (map.date < 0) throw new Error('Could not find a Date column');
  const groups = new Map();
  const fallback = last4(name) ? `${name.replace(/\.[^.]+$/, '')}` : '';
  for (const r of rows.slice(map.header + 1)) {
    const date = isoDate(r[map.date]);
    if (!date || skipLine.test(String(map.name >= 0 ? r[map.name] : r.join(' ')).trim())) continue;
    if (map.status >= 0 && /reviewed|categori[sz]ed|added|matched/i.test(String(r[map.status]))) continue;
    const account = String((map.account >= 0 ? r[map.account] : '') || fallback).trim();
    const key = account + '|' + date.slice(0, 7);
    if (!groups.has(key)) groups.set(key, { account, month: date.slice(0, 7), dates: [] });
    groups.get(key).dates.push(date);
  }
  if (!groups.size) throw new Error('No dated transactions found');
  return [...groups.values()].map((g) => {
    g.dates.sort();
    return { type, name, account: g.account, month: g.month, start: g.dates[0], end: g.dates.at(-1), count: g.dates.length, verified: false,
      status: `${g.dates.length} transactions in ${g.month} – check and verify` };
  });
}

export function readOFX(text, type, name) {
  const blocks = text.match(/<(?:STMTRS|CCSTMTRS)>[\s\S]*?<\/(?:STMTRS|CCSTMTRS)>/gi) || [text];
  const out = [];
  for (const b of blocks) {
    const tag = (t, s = b) => s.match(new RegExp('<' + t + '>([^<\\r\\n]+)', 'i'))?.[1].trim();
    const account = `${tag('ORG', text) || tag('BANKID') || 'Account'} • ${(tag('ACCTID') || '').slice(-4)}`;
    const byMonth = {};
    for (const t of b.match(/<STMTTRN>[\s\S]*?(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi) || []) {
      const d = isoDate(tag('DTPOSTED', t));
      if (d) byMonth[d.slice(0, 7)] = (byMonth[d.slice(0, 7)] || 0) + 1;
    }
    for (const [month, count] of Object.entries(byMonth)) out.push({ type, name, account, month, count, start: '', end: '', verified: false, status: 'OFX/QBO – verify' });
  }
  if (!out.length) throw new Error('No transactions in this OFX/QBO file');
  return out;
}

async function pdfjs() {
  const lib = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  lib.GlobalWorkerOptions.workerSrc = worker;
  return lib;
}

export async function readPDFText(file) {
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
  try {
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const items = (await (await doc.getPage(i)).getTextContent()).items;
      const lines = [];
      for (const t of items) {
        const y = t.transform[5];
        let line = lines.find((l) => Math.abs(l.y - y) < 3);
        if (!line) { line = { y, parts: [] }; lines.push(line); }
        line.parts.push({ x: t.transform[4], s: t.str });
      }
      pages.push(lines.sort((a, b) => b.y - a.y).map((l) => l.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join('  ')).join('\n'));
    }
    return pages;
  } finally { await doc.destroy(); }
}

/** First pages of a PDF as JPEG data URLs, for the AI fallback. */
export async function pdfImages(file, maxPages = 6) {
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
  try {
    const out = [];
    for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
      const page = await doc.getPage(i);
      const vp = page.getViewport({ scale: 1.6 });
      const canvas = document.createElement('canvas');
      canvas.width = vp.width; canvas.height = vp.height;
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
      out.push(canvas.toDataURL('image/jpeg', 0.72));
    }
    return out;
  } finally { await doc.destroy(); }
}

export function imageFileToDataUrl(file) {
  return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(file); });
}

const dateRx = /(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2}|[A-Z][a-z]+ \d{1,2}, \d{4})/;
/** One PDF statement → one row. Known layouts first, then a count of lines that start with a date and carry an amount. */
export function pdfStatement(pages, type, name, sourcePath = name) {
  const text = pages.join('\n');
  if (text.replace(/\s/g, '').length < 80) return [{ type, name, account: '', month: '', count: '', start: '', end: '', verified: false, status: 'Scanned PDF – use "Read with AI" or enter the count', scanned: true }];
  const accountNumber = text.match(/account\s+(?:number|no\.?|ending in)\s*[:#]?\s*(?:(?:[Xx*•]+)[ \t-]*)*(\d[\d \t-]{2,}\d)/i)?.[1]
    || text.match(/ACCOUNT NUMBER\s+STATEMENT PERIOD[^\n]*\n[^\n]*?\b(\d{8,})\b/i)?.[1];
  const acct = accountNumber?.replace(/\D/g, '').slice(-4) || sourcePath.match(/(?:checking|savings|account|card)[^/\d]*(\d{4})\b/i)?.[1];
  const inst = /bank of america|bofa/i.test(sourcePath) ? 'Bank of America' : /home depot|citi/i.test(sourcePath) ? 'Citi Home Depot' :
    /m&t/i.test(sourcePath) ? 'M&T Bank' : /chase/i.test(sourcePath) ? 'Chase' : /paypal/i.test(sourcePath) ? 'PayPal' :
      text.split('\n').find((l) => /^(Bank of America|American Express|Chase|Citibank|Discover|PayPal|Wells Fargo|Capital One)\b/i.test(l.trim()))?.trim().split(/\s{2,}/)[0];
  let start = '', end = '', count = '', how = '';
  let m = text.match(new RegExp(`(?:statement period|period|statement dates|for)\\s*:?\\s*${dateRx.source}\\s*(?:to|through|–|—|-)\\s*${dateRx.source}`, 'i'))
    || text.match(/Opening\/Closing Date\s*(\d+\/\d+\/\d+)\s*-\s*(\d+\/\d+\/\d+)/i)
    || text.match(/Balance Summary\s*\((\d+\/\d+\/\d+)\s*-\s*(\d+\/\d+\/\d+)\)/i);
  if (m) { start = isoDate(m[1]); end = isoDate(m[2]); }
  if (!end && inst === 'M&T Bank') {
    const dates = text.match(/STATEMENT PERIOD[^\n]*\n[^\n]*?(\d{1,2}\/\d{1,2}\/\d{2,4})\s*-\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i);
    if (dates) { start = isoDate(dates[1]); end = isoDate(dates[2]); }
  }
  if (!end && inst === 'Citi Home Depot') {
    const closingDate = text.match(/(?<!Next )Closing Date\s+(\d{1,2}\/\d{1,2}\/\d{2,4})/i);
    if (closingDate) end = isoDate(closingDate[1]);
  }
  const dep = text.match(/# of deposits\/credits:\s*(\d+)/i), wd = text.match(/# of withdrawals\/debits:\s*(\d+)/i);
  const ids = [...text.matchAll(/\bID:\s*([A-Z0-9]{12,})\b/g)];
  if (dep && wd) { count = Number(dep[1]) + Number(wd[1]); how = 'printed deposit + withdrawal counts'; }
  else if (ids.length) { count = new Set(ids.map((x) => x[1])).size; how = 'unique transaction IDs'; }
  else {
    count = text.split('\n').filter((l) => /^\s*(?:\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?|\d{4}-\d{2}-\d{2})\s+/.test(l) && /\d[,.]\d{2}\b/.test(l) && !skipLine.test(l.replace(/^\S+\s+/, ''))).length;
    how = 'lines with a date and an amount';
  }
  return [{ type, name, account: acct ? `${inst || 'Account'} • ${acct}` : inst === 'PayPal' ? 'PayPal' : '', month: end ? end.slice(0, 7) : '', start, end, count,
    verified: false, status: `PDF: ${count} (${how}) – check against the statement`, pdfText: text.slice(0, 100000) }];
}

export async function readSpreadsheet(file) {
  const { default: readXlsx } = await import('read-excel-file/browser');
  const sheets = await readXlsx(file);
  return sheets.map((s) => ({ name: s.sheet, rows: s.data.map((r) => r.map((c) => (c instanceof Date ? isoDate(c) : c == null ? '' : c))) }));
}

/** Guess the document type from its path inside a ZIP. */
export function guessType(path) {
  const p = path.toLowerCase();
  if (/shopify|fareharbou?r/.test(p)) return 'ar';
  if (/general.?ledger|\bgl\b|transaction.?detail/.test(p)) return 'gl';
  if (/credit.?card|\bcard\b|amex|american express|visa|mastercard|chase|citi/.test(p)) return 'cc';
  if (/bank|checking|savings|statement|bofa|paypal|wells|m&t/.test(p)) return 'bank';
  return 'other';
}

/** Read one file. Returns { rows, other } – `other` lists files kept aside (e.g. AR reports inside a ZIP). */
export async function readFile(file, type, sourcePath = file.name) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'zip') {
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const rows = [], other = [];
    for (const e of Object.values(zip.files)) {
      if (e.dir || e.name.split('/').some((p) => p === '__MACOSX' || p.startsWith('.'))) continue;
      const t = guessType(e.name);
      if (t === 'ar') {
        rows.push({ type: 'other', name: e.name, account: '', month: '', count: '', verified: false, status: 'AR reference · kept out of bank and card counts' });
        continue;
      }
      if (t === 'other') { other.push(e.name); continue; }
      const blob = await e.async('blob');
      const res = await readFile(new File([blob], e.name.split('/').pop()), t, e.name).catch((err) => ({ rows: [{ type: t, name: e.name, account: '', month: '', count: '', verified: false, status: 'Could not read: ' + err.message }], other: [] }));
      rows.push(...res.rows); other.push(...res.other);
    }
    return { rows, other };
  }
  if (ext === 'pdf') {
    if (type === 'gl') throw new Error('Upload the GL as Excel or CSV (PDF GLs lose their columns)');
    return { rows: pdfStatement(await readPDFText(file), type, file.name, sourcePath), other: [] };
  }
  if (ext === 'ofx' || ext === 'qbo' || ext === 'qfx') return { rows: readOFX(await file.text(), type, file.name), other: [] };
  let sheets;
  if (ext === 'csv' || ext === 'txt') sheets = [{ name: '', rows: csv(await file.text()) }];
  else if (ext === 'xlsx') sheets = await readSpreadsheet(file);
  else if (ext === 'xls') throw new Error('Old .xls files are not supported: open in Excel and save as .xlsx or .csv');
  else throw new Error('Unsupported file type: ' + ext);
  const rows = [];
  for (const s of sheets) {
    if (!s.rows.length) continue;
    const label = file.name + (sheets.length > 1 ? ` (${s.name})` : '');
    const map = detectColumns(s.rows);
    rows.push(...(type === 'gl' ? toGL(s.rows, map, label) : toStatements(s.rows, map, type, label)));
  }
  if (!rows.length) throw new Error('No data found');
  return { rows, other: [] };
}

/** Stored compact GL → lines countTransactions understands. */
export function glLinesFromDoc(doc) {
  return (doc.glTx || []).flatMap(([date, type, accts, k]) =>
    String(accts || '').split(' | ').filter(Boolean).map((account) => ({ date, type, number: k, name: '', account })));
}
