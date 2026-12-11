import { Router } from 'express';
import { ah, HttpError, allowedRoles } from '../auth.js';
import { getWorkflowPeople, getWorkflowCapacity } from '../services/workflow-data.js';
import { getSettings } from '../models/planner.js';
import { capacity } from '../../../shared/estimate.js';

const r = Router();
const isId = (s) => /^[0-9a-f]{24}$/i.test(String(s));

// Everyone active in Workflow, for choosing the team on an estimate.
r.get('/people', ah(async (_req, res) => {
  const users = await getWorkflowPeople();
  res.json(users.map((u) => ({ id: String(u._id), name: u.name, email: u.email, role: u.role, title: u.title || '',
    plannerAccess: allowedRoles().includes(String(u.role).toLowerCase()) })));
}));

export function leaveDates(records, start, end) {
  const out = new Set();
  for (const l of records) {
    const from = l.date < start ? start : l.date;
    const to = l.period ? (l.through && l.through < end ? l.through : end) : l.date;
    if (to < start || from > end) continue;
    const d = new Date(from + 'T00:00:00Z'), last = new Date(to + 'T00:00:00Z');
    while (d <= last && out.size < 1000) { out.add(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  }
  return [...out];
}

// Team capacity before a deadline, from Daily Work leave (and optionally hours already committed in work distribution).
r.post('/capacity', ah(async (req, res) => {
  const { start, deadline, memberIds = [], useCommitted = false } = req.body || {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start || '') || !/^\d{4}-\d{2}-\d{2}$/.test(deadline || '') || start > deadline)
    throw new HttpError(400, 'Choose a start date and a deadline after it');
  if (!Array.isArray(memberIds)) throw new HttpError(400, 'Choose team members from Workflow');
  const ids = memberIds.filter(isId).slice(0, 100).map(String);
  const { settings } = await getSettings();
  const { users, leave, dist } = await getWorkflowCapacity({ memberIds: ids, start, deadline, useCommitted: Boolean(useCommitted) });
  const members = users.map((u) => {
    const id = String(u._id);
    return { id, name: u.name, leave: leaveDates(leave.filter((l) => l.memberId === id), start, deadline),
      committedHoursPerDay: dist.filter((d) => d.memberId === id).reduce((s, d) => s + (Number(d.hours) || 0), 0) };
  });
  res.json(capacity({ start, deadline, members, settings, useCommitted }));
}));

export default r;
