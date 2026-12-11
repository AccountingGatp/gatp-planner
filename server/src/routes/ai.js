// AI fallback for statements the browser can't read (scanned PDFs, photos, unusual layouts).
// Uses your OpenAI key on the server; the browser never sees it. Results stay "unverified" until a person ticks them.
import { Router } from 'express';
import OpenAI from 'openai';
import { ah, HttpError } from '../auth.js';

const r = Router();
let client = null;
const openai = () => {
  if (!process.env.OPENAI_API_KEY) throw new HttpError(503, 'AI extraction is not configured (OPENAI_API_KEY)');
  if (!process.env.OPENAI_MODEL) throw new HttpError(503, 'AI extraction is not configured (OPENAI_MODEL)');
  client ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  return client;
};

const SYSTEM = `You read bank and credit card statements for an accounting firm.
Return JSON only: {"statements":[{"account":string,"type":"bank"|"cc","start":"YYYY-MM-DD","end":"YYYY-MM-DD","count":integer,"confidence":"high"|"medium"|"low","notes":string}]}.
- account: institution name plus the last 4 digits of the account, e.g. "Chase • 3025".
- count: the number of individual transactions in the statement period (deposits, withdrawals, card charges, fees, cheques).
  Do not count balances, totals, subtotals, or summary lines. If the statement prints the number of deposits and withdrawals, use those.
- One entry per statement period found. Use "" for anything you cannot read, and say why in notes. Never guess digits.`;

r.post('/ai/extract', ah(async (req, res) => {
  const { fileName = '', text = '', images = [], type = 'bank' } = req.body || {};
  if (!text && !images.length) throw new HttpError(400, 'Send the statement text or page images');
  if (String(text).length > 120000) throw new HttpError(413, 'Statement text is too long; split the file');
  const imgs = (Array.isArray(images) ? images : []).filter((u) => typeof u === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(u)).slice(0, 8);
  if (imgs.reduce((s, u) => s + u.length, 0) > 3_800_000) throw new HttpError(413, 'Images are too large; send fewer pages');
  const content = [{ type: 'text', text: `File: ${String(fileName).slice(0, 200)}\nDocument type: ${type === 'cc' ? 'credit card statement' : 'bank statement'}\n\n${text ? 'Extracted text:\n' + String(text) : 'The statement pages are attached as images.'}` },
    ...imgs.map((url) => ({ type: 'image_url', image_url: { url, detail: 'high' } }))];
  let out;
  try {
    const resp = await openai().chat.completions.create({
      model: process.env.OPENAI_MODEL,
      response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content }],
    });
    out = JSON.parse(resp.choices?.[0]?.message?.content || '{}');
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(502, 'AI extraction failed: ' + (e?.message || 'unknown error'));
  }
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const statements = (Array.isArray(out.statements) ? out.statements : []).slice(0, 50).map((s) => ({
    account: String(s.account || '').slice(0, 120), type: s.type === 'cc' ? 'cc' : 'bank',
    start: day.test(s.start) ? s.start : '', end: day.test(s.end) ? s.end : '',
    count: Number.isInteger(s.count) && s.count >= 0 ? s.count : '', confidence: ['high', 'medium', 'low'].includes(s.confidence) ? s.confidence : 'low',
    notes: String(s.notes || '').slice(0, 300),
  }));
  res.json({ statements });
}));

export default r;
