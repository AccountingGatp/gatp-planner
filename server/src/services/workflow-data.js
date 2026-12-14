import { wf } from '../models/workflow.js';

export const usesWorkflowApi = () => Boolean(process.env.WORKFLOW_API_URL || process.env.WORKFLOW_PLANNER_API_KEY);

function unavailable() {
  return Object.assign(new Error('Workflow data is unavailable. Check the Planner integration settings.'), { status: 503 });
}

async function request(path, body) {
  try {
    const url = new URL(process.env.WORKFLOW_API_URL);
    const token = process.env.WORKFLOW_PLANNER_API_KEY;
    const local = !process.env.VERCEL && process.env.NODE_ENV !== 'production' &&
      url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if ((!local && url.protocol !== 'https:') || url.username || url.password || !token || token.length < 32) throw unavailable();
    const response = await fetch(new URL(`/api/planner/v1/${path}`, url), {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw unavailable();
    return await response.json();
  } catch {
    throw unavailable();
  }
}

export async function getWorkflowUser(filter) {
  if (usesWorkflowApi()) return request('user', { id: filter._id, email: filter.email });
  return wf().User.findOne({ ...filter, deletedAt: null }).lean();
}

export async function getWorkflowPeople() {
  if (usesWorkflowApi()) return request('people');
  return wf().User.find({ deletedAt: null, active: { $ne: false } }).select('name email role title').sort({ name: 1 }).lean();
}

export async function getWorkflowProjects() {
  if (usesWorkflowApi()) return request('projects');
  const { ClientProject, Client } = wf();
  const [projects, clients] = await Promise.all([
    ClientProject.find({ deletedAt: null }).select('name client referenceClient businessType description projectManager.name').lean(),
    Client.find({}).select('name standaloneProject').lean(),
  ]);
  return { projects, clients };
}

export async function getWorkflowCatalog(projectIds) {
  if (!projectIds.length) return { items: [], groups: [] };
  if (usesWorkflowApi()) return request('catalog', { projectIds });
  const { ProjectWorkItem, AutomationGroup } = wf();
  const [items, groups] = await Promise.all([
    ProjectWorkItem.find({ project: { $in: projectIds }, active: { $ne: false } })
      .select('title category software weeklyHours frequency automationStatus automationApp links project responsible').lean(),
    AutomationGroup.find({ _id: { $in: projectIds } }).lean(),
  ]);
  return { items, groups };
}

export async function getWorkflowCapacity({ memberIds, start, deadline, useCommitted }) {
  if (!memberIds.length) return { users: [], leave: [], dist: [] };
  if (usesWorkflowApi()) return request('capacity', { memberIds, start, deadline, useCommitted });
  const { User, Leave, WorkDistribution } = wf();
  const [users, leave, dist] = await Promise.all([
    User.find({ _id: { $in: memberIds } }).select('name').lean(),
    Leave.find({ memberId: { $in: memberIds }, date: { $lte: deadline },
      $or: [{ period: { $ne: true }, date: { $gte: start } }, { period: true }] }).lean(),
    useCommitted ? WorkDistribution.find({ memberId: { $in: memberIds } }).lean() : [],
  ]);
  return { users, leave, dist };
}
