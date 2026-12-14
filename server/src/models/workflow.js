// READ-ONLY views of Workflow's collections. Field names copy Workflow's Mongoose schemas
// (github.com/AccountingGatp/workflow, server/src/models/index.js and daily-work/models.js).
// Every write is refused in code; use a read-only Atlas user as well.
import mongoose from 'mongoose';
import { db } from '../db.js';

const { Schema } = mongoose;
const ObjectId = Schema.Types.ObjectId;

function readOnly(schema) {
  const refuse = function () { throw new Error('Workflow data is read-only in GATP Planner'); };
  for (const op of ['save', 'validate']) schema.pre(op, refuse);
  for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'findOneAndReplace'])
    schema.pre(op, refuse);
  schema.pre('insertMany', refuse);
  return schema;
}
const opts = { strict: false, versionKey: false };

const schemas = {
  User: [new Schema({ name: String, email: String, role: String, title: String, active: Boolean, deletedAt: Date }, opts), 'users'],
  Team: [new Schema({ name: String, archived: Boolean }, opts), 'teams'],
  TeamMembership: [new Schema({ user: ObjectId, team: ObjectId, teamRole: String, removedAt: Date }, opts), 'team_memberships'],
  Client: [new Schema({ name: String, accountingId: String, status: String, contactName: String, contactEmail: String, standaloneProject: Boolean }, opts), 'clients'],
  ClientProject: [new Schema({ client: ObjectId, referenceClient: ObjectId, projectManager: { name: String }, name: String, description: String, businessType: String, deletedAt: Date,
    tools: [{ name: String, purpose: String, url: String }], automations: [String] }, opts), 'clientprojects'],
  ProjectWorkItem: [new Schema({ project: ObjectId, client: ObjectId, title: String, category: String, responsible: String,
    weeklyHours: String, frequency: String, executionDay: String, software: String, automationStatus: Boolean,
    automationApp: { name: String, url: String }, notes: String, links: [{ label: String, url: String }], active: Boolean }, opts), 'project_work_items'],
  AutomationGroup: [new Schema({ _id: ObjectId, links: [{ name: String, url: String }] }, opts), 'automation_groups'],
};
const dailySchemas = {
  Leave: [new Schema({ _id: String, memberId: String, date: String, period: Boolean, through: String }, opts), 'leave'],
  Member: [new Schema({ _id: String, enrolled: Boolean, shift: String }, opts), 'members'],
  WorkDistribution: [new Schema({ _id: String, projectId: String, memberId: String, hours: Number }, opts), 'work_distribution'],
  DailyProject: [new Schema({ name: String, clientId: String, workflowProjectId: String, archived: Boolean }, opts), 'projects'],
};
for (const [s] of [...Object.values(schemas), ...Object.values(dailySchemas)]) readOnly(s);

export function wf() {
  const { workflow, daily } = db();
  const m = (c, name, [schema, coll]) => c.models[name] || c.model(name, schema, coll);
  const out = {};
  for (const [name, def] of Object.entries(schemas)) out[name] = m(workflow, name, def);
  for (const [name, def] of Object.entries(dailySchemas)) out[name] = m(daily, name, def);
  return out;
}
