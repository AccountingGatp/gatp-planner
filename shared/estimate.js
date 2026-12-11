// Three-tier estimate: Automation (base minutes), Manual (base × multiplier), Hybrid (per task).
import { DEFAULT_TASKS, DEFAULT_SETTINGS } from './catalog.js';

const n0 = (v) => Math.max(0, Number(v) || 0);

export const timelineModes = ['automation', 'manual', 'hybrid'];

export function applyTimeStandards(tasks, rates = {}) {
  return tasks.map((task) => Object.hasOwn(rates, task.key)
    ? { ...task, minutes: rates[task.key], range: undefined }
    : task);
}

/** Units of work per task from the counts and the client setup. */
export function computeUnits(count, setup = {}) {
  const M = count.months.length;
  const c = count.categories;
  const manual = setup.manualCounts || {}; // used when there is no verified GL
  const fromGL = (k) => (count.hasGL ? c[k] : n0(manual[k]));
  const R = setup.recMode === 'month' ? M : 1;
  const payroll = count.hasGL && c.payroll_je ? c.payroll_je : n0(setup.payrollPerMonth) * M;
  const includedLoans = count.loanAccounts.filter((l) => l.included).length;
  const loans = n0(setup.loans) || includedLoans || (fromGL('loan_tx') > 0 ? 1 : 0);
  const assets = n0(setup.assets);
  const portals = Array.isArray(setup.portals) ? setup.portals.filter(Boolean).length : n0(setup.portals);
  return {
    bank_cat: count.totals.toCategorise,
    bank_rec: count.totals.reconciliations,
    invoices: fromGL('invoices'),
    bills: fromGL('bills'),
    payments: fromGL('payments'),
    deposits: fromGL('deposits'),
    loan_tx: fromGL('loan_tx'),
    ic_tx: fromGL('ic_tx'),
    payroll_je: payroll,
    assets,
    coa: setup.coa === false ? 0 : 1,
    rec_ar: setup.hasAR === false ? 0 : R,
    rec_ap: setup.hasAP === false ? 0 : R,
    rec_loan: loans * R,
    rec_payroll: payroll > 0 ? R : 0,
    rec_assets: assets * R,
    portal_rec: portals * M,
    finalization: 1,
    communication: 1,
    onboarding: 1,
  };
}

/**
 * @param {object} p
 * @param {object[]} [p.tasks]      catalogue (DEFAULT_TASKS shape)
 * @param {object}   p.units        key -> units
 * @param {object}   [p.decisions]  key -> {tier:'automation'|'manual', reason, flags, sop, app}
 * @param {object}   [p.overrides]  key -> {tier, note}
 * @param {object[]} [p.extras]     [{name, qty, minutes, tier}]
 * @param {object}   [p.settings]
 */
export function computeEstimate({ tasks = DEFAULT_TASKS, units, decisions = {}, overrides = {}, extras = [], settings = DEFAULT_SETTINGS }) {
  const mult = Number(settings.manualMultiplier) > 0 ? Number(settings.manualMultiplier) : 2;
  const rows = tasks.map((t) => {
    const u = n0(units[t.key]);
    const base = n0(t.minutes);
    const auto = u * base, manual = auto * mult;
    const d = decisions[t.key];
    const o = overrides[t.key];
    const tier = o?.tier || d?.tier || 'manual';
    const hasRange = Array.isArray(t.range) && t.range.length === 2 && t.range.every(Number.isFinite);
    const lowBase = hasRange ? u * t.range[0] : auto, highBase = hasRange ? u * t.range[1] : auto;
    return {
      key: t.key, name: t.name, group: t.group, unit: t.unit, units: u, minutesPerUnit: base,
      automation: auto, manual, hybrid: tier === 'automation' ? auto : manual, tier,
      overridden: !!o, reason: o?.note || d?.reason || (d ? '' : 'No decision yet: manual minutes used'),
      flags: d?.flags || [], sop: d?.sop || [], app: d?.app || null, match: d?.match || null,
      low: { automation: lowBase, manual: lowBase * mult, hybrid: tier === 'automation' ? lowBase : lowBase * mult },
      high: { automation: highBase, manual: highBase * mult, hybrid: tier === 'automation' ? highBase : highBase * mult },
    };
  });
  for (const [i, e] of extras.entries()) {
    // Extra tasks are entered as the minutes they actually take, so they count the same in every tier.
    const m = n0(e.qty) * n0(e.minutes);
    rows.push({ key: 'extra_' + i, name: e.name || 'Additional task', group: 'Additional tasks', unit: 'unit', units: n0(e.qty),
      minutesPerUnit: n0(e.minutes), automation: m, manual: m, hybrid: m, tier: 'manual', overridden: false, reason: 'Added by hand',
      flags: [], sop: [], app: null, match: null,
      low: { automation: m, manual: m, hybrid: m }, high: { automation: m, manual: m, hybrid: m } });
  }
  const totals = {};
  for (const tier of ['automation', 'manual', 'hybrid']) {
    const minutes = rows.reduce((s, r) => s + r[tier], 0);
    const low = rows.reduce((s, r) => s + r.low[tier], 0);
    const high = rows.reduce((s, r) => s + r.high[tier], 0);
    totals[tier] = { minutes, hours: round2(minutes / 60), lowHours: round2(low / 60), highHours: round2(high / 60) };
  }
  const groups = {};
  for (const r of rows) {
    groups[r.group] ??= { automation: 0, manual: 0, hybrid: 0 };
    for (const tier of ['automation', 'manual', 'hybrid']) groups[r.group][tier] += r[tier] / 60;
  }
  return { rows, totals, groups };
}

export const round2 = (v) => Math.round(v * 100) / 100;

const iso = (d) => d.toISOString().slice(0, 10);
const isHoliday = (dateIso, holidays) => holidays.includes(dateIso) || holidays.includes(dateIso.slice(5));

/** Weekdays from start to end (both inclusive, ISO dates), minus holidays. */
export function workingDays(start, end, holidays = []) {
  const out = [];
  if (!start || !end || start > end) return out;
  const d = new Date(start + 'T00:00:00Z');
  const last = new Date(end + 'T00:00:00Z');
  while (d <= last && out.length < 800) {
    const w = d.getUTCDay(), s = iso(d);
    if (w !== 0 && w !== 6 && !isHoliday(s, holidays)) out.push(s);
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/**
 * Team capacity before the deadline.
 * members: [{id, name, leave:[ISO dates], committedHoursPerDay}]
 */
export function capacity({ start, deadline, members = [], settings = DEFAULT_SETTINGS, useCommitted = false }) {
  const days = workingDays(start, deadline, settings.holidays || []);
  const hpd = n0(settings.hoursPerDay) || 8;
  const people = members.map((m) => {
    const leave = new Set(m.leave || []);
    const workDays = days.filter((d) => !leave.has(d)).length;
    const free = useCommitted ? Math.max(0, hpd - n0(m.committedHoursPerDay)) : hpd;
    return { id: m.id, name: m.name, workDays, leaveDays: days.length - workDays, hoursPerDay: free, hours: workDays * free };
  });
  return { workingDays: days.length, hours: people.reduce((s, p) => s + p.hours, 0), people };
}

/** Feasible / Rush per tier, and how many extra people close the gap. */
export function deadlineCheck(totals, cap, settings = DEFAULT_SETTINGS) {
  const hpd = n0(settings.hoursPerDay) || 8;
  const out = {};
  for (const tier of ['automation', 'manual', 'hybrid']) {
    const need = totals[tier].hours;
    const gap = round2(need - cap.hours);
    const perPerson = cap.workingDays * hpd;
    out[tier] = gap <= 0
      ? { status: 'Feasible', needHours: need, spareHours: -gap }
      : { status: 'Rush', needHours: need, shortHours: gap, extraPeople: perPerson ? Math.ceil(gap / perPerson) : null };
  }
  return out;
}
