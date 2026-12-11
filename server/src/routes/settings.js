import { Router } from 'express';
import { ah, HttpError, requireSettingsEditor } from '../auth.js';
import { pm, getSettings } from '../models/planner.js';
import { DEFAULT_TASKS, DEFAULT_SETTINGS } from '../../../shared/catalog.js';

const r = Router();

r.get('/settings', ah(async (_req, res) => res.json({ ...(await getSettings()), defaults: { tasks: DEFAULT_TASKS, settings: DEFAULT_SETTINGS } })));

r.put('/settings', requireSettingsEditor, ah(async (req, res) => {
  const { tasks, settings } = req.body || {};
  if (!Array.isArray(tasks) || !tasks.length || tasks.length > 100) throw new HttpError(400, 'Send the task list');
  const clean = tasks.map((t) => {
    const minutes = Number(t.minutes);
    if (!t.key || !t.name || !Number.isFinite(minutes) || minutes < 0) throw new HttpError(400, `Check task "${t.name || t.key}"`);
    const range = Array.isArray(t.range) && t.range.length === 2 && t.range.every((x) => Number.isFinite(Number(x))) ? t.range.map(Number) : undefined;
    return { key: String(t.key).slice(0, 40), name: String(t.name).slice(0, 120), unit: String(t.unit || '').slice(0, 40), group: String(t.group || 'Other').slice(0, 60),
      minutes, range, match: (Array.isArray(t.match) ? t.match : []).map((m) => String(m).toLowerCase().trim()).filter(Boolean).slice(0, 40) };
  });
  const s = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  const out = {
    manualMultiplier: Math.min(10, Math.max(1, Number(s.manualMultiplier) || 2)),
    hoursPerDay: Math.min(16, Math.max(1, Number(s.hoursPerDay) || 8)),
    autoWithoutApp: s.autoWithoutApp === 'manual' ? 'manual' : 'auto',
    holidays: (Array.isArray(s.holidays) ? s.holidays : []).map(String).filter((h) => /^(\d{4}-)?\d{2}-\d{2}$/.test(h)).slice(0, 100),
    segments: (Array.isArray(s.segments) ? s.segments : DEFAULT_SETTINGS.segments).slice(0, 20).map((g) => ({
      key: String(g.key).slice(0, 30), name: String(g.name).slice(0, 60), businessTypeMatch: String(g.businessTypeMatch || '').slice(0, 200),
      projectIds: (g.projectIds || []).filter((x) => /^[0-9a-f]{24}$/i.test(x)) })),
  };
  for (const g of out.segments) if (g.businessTypeMatch) { try { new RegExp(g.businessTypeMatch, 'i'); } catch { throw new HttpError(400, `Segment "${g.name}": the match pattern is not valid`); } }
  await pm().Settings.updateOne({ _id: 'main' }, { $set: { tasks: clean, settings: out, updatedBy: req.user.name } }, { upsert: true });
  res.json(await getSettings());
}));

export default r;
