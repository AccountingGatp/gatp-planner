// This app's own collections, in the planner database (default name: gatp_planner).
import mongoose from 'mongoose';
import { db } from '../db.js';
import { testLoginEnabled } from '../test-login.js';
import { DEFAULT_TASKS, DEFAULT_SETTINGS } from '../../../shared/catalog.js';

const { Schema } = mongoose;
const Mixed = Schema.Types.Mixed;
const ts = { timestamps: true };

export const PROSPECT_STATUSES = ['enquiry', 'meeting', 'documents', 'estimating', 'review', 'approved', 'proposal_sent', 'accepted', 'lost'];
export const ESTIMATE_STATUSES = ['draft', 'reviewed', 'approved'];

const taskSchema = new Schema({
  key: { type: String, required: true }, name: { type: String, required: true }, unit: String, group: String,
  minutes: { type: Number, min: 0, required: true }, range: [Number], match: [String],
}, { _id: false });

const settingsSchema = new Schema({
  _id: { type: String, default: 'main' },
  tasks: [taskSchema],
  settings: Mixed, // manualMultiplier, hoursPerDay, autoWithoutApp, holidays, segments
  updatedBy: String,
}, ts);

// Counts only: client files are read in the browser and never stored.
const documentSchema = new Schema({
  name: String, type: { type: String, enum: ['bank', 'cc', 'gl', 'other'] }, account: String, month: String,
  start: String, end: String, count: Mixed, verified: Boolean, status: String, glLines: Number,
  // GL only: one entry per unique transaction, [date, type, accounts joined by " | ", short hash of number+payee for de-duplication]. No amounts, payees or memos.
  glTx: Mixed,
}, { _id: true });

const estimateSchema = new Schema({
  version: { type: Number, required: true },
  status: { type: String, enum: ESTIMATE_STATUSES, default: 'draft' },
  note: String,
  mode: { type: String, enum: ['automation', 'manual', 'hybrid'], default: 'hybrid' },
  rates: Mixed,
  planning: new Schema({ people: Number, hoursPerDay: Number }, { _id: false }),
  months: [String],
  units: Mixed,          // task key -> units
  counts: Mixed,         // summary of countTransactions (basis, accounts, totals, missing months)
  decisions: Mixed,      // Hybrid decisions at the time of saving
  overrides: Mixed,      // task key -> {tier, note}
  extras: [{ name: String, qty: Number, minutes: Number, _id: false }],
  tasks: [taskSchema],   // the catalogue used, so old versions keep their numbers
  settings: Mixed,
  results: Mixed,        // computeEstimate output (server recomputed)
  capacity: Mixed,
  deadline: Mixed,
  price: { amount: Number, currency: { type: String, default: 'USD' }, note: String },
  proposedDeadline: String,
  createdBy: String, reviewedBy: String, reviewedAt: Date, approvedBy: String, approvedAt: Date,
}, { _id: false, timestamps: true });

const prospectSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 160 },
  status: { type: String, enum: PROSPECT_STATUSES, default: 'enquiry' },
  lostReason: String,
  segment: String,
  software: String,
  contact: { name: String, email: String, phone: String },
  source: String, // how the enquiry came in
  periodFrom: String, periodTo: String, // YYYY-MM
  deadline: String, // YYYY-MM-DD
  workStart: String, // YYYY-MM-DD, default today
  owner: String, // Workflow user id
  team: [String], // Workflow user ids, for capacity
  referenceProjects: [String], // Workflow project ids to compare against (empty = by segment)
  setup: {
    payrollPerMonth: Number, assets: Number, loans: Number, portals: [String], recMode: { type: String, default: 'period' },
    coa: { type: Boolean, default: true }, hasAR: { type: Boolean, default: true }, hasAP: { type: Boolean, default: true },
    manualCounts: Mixed,
  },
  countOptions: Mixed, // excludedBankAccounts, excludedLoan, excludedIC, booked, na
  documents: [documentSchema],
  meetingNotes: String,
  estimates: [estimateSchema],
  clientProposal: {
    type: new Schema({
      estimateVersion: Number, selectedPlanId: String,
      reference: String, clientName: String, contactName: String, contactEmail: String, sender: String, replyTo: String,
      plans: [new Schema({ id: String, version: Number, name: String, scope: String, amount: Number, currency: String,
        billing: { type: String, enum: ['once', 'monthly'], default: 'once' }, deadline: String, period: String }, { _id: false })],
      sentAt: Date, selectedVersion: Number, selectedAt: Date, selectedBy: String, portalExpiresAt: Date,
      // Tiered proposals (Lite / Plus / Premium with services), hosted by the Planner at /proposal#<token>.
      kind: String, // 'tiered' | undefined (older free-text plans)
      segment: String, band: Number, fees: Mixed, // fees: approver-agreed monthly fee per plan id, overriding the band price
      offer: [String], recommended: [String], reasons: Mixed,
      catchup: new Schema({ amount: Number, currency: String, deadline: String, period: String, scope: String }, { _id: false }),
      startDate: String, due: String,
      tokenHash: String, openedAt: Date,
      selection: new Schema({ planId: String, adds: [String], monthly: Number, quoted: Number, base: Number, fixed: Number, catchup: Number, at: Date, by: String }, { _id: false }),
    }, { _id: false }),
    default: undefined,
  },
  activity: [{ at: { type: Date, default: Date.now }, by: String, action: String, _id: false }],
  handoverAt: Date,
}, { ...ts, optimisticConcurrency: true });
prospectSchema.index({ status: 1, updatedAt: -1 });
prospectSchema.index({ 'clientProposal.tokenHash': 1 }, { sparse: true });

export function pm() {
  const { planner } = db();
  const m = (name, schema, coll) => planner.models[name] || planner.model(name, schema, coll);
  if (testLoginEnabled()) {
    return {
      Settings: m('TestSettings', settingsSchema, 'test_settings'),
      Prospect: m('TestProspect', prospectSchema, 'test_prospects'),
    };
  }
  return {
    Settings: m('Settings', settingsSchema, 'settings'),
    Prospect: m('Prospect', prospectSchema, 'prospects'),
  };
}

export async function getSettings() {
  const { Settings } = pm();
  const doc = await Settings.findById('main').lean();
  return {
    tasks: doc?.tasks?.length ? doc.tasks : DEFAULT_TASKS,
    settings: { ...DEFAULT_SETTINGS, ...(doc?.settings || {}) },
  };
}
