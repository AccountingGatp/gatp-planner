// Reads Workflow's Master Task List and Automations by segment.
import { wf } from '../models/workflow.js';
import { automationCode } from '../../../shared/hybrid.js';

function safeRegex(src) {
  if (!src) return null;
  try { return new RegExp(src, 'i'); } catch { return null; }
}

export async function listProjects() {
  const { ClientProject, Client } = wf();
  const [projects, clients] = await Promise.all([
    ClientProject.find({ deletedAt: null }).select('name client businessType description').lean(),
    Client.find({}).select('name status').lean(),
  ]);
  const byId = new Map(clients.map((c) => [String(c._id), c]));
  return projects.map((p) => ({ id: String(p._id), name: p.name, clientId: String(p.client), clientName: byId.get(String(p.client))?.name || '',
    businessType: p.businessType || '', description: p.description || '' }));
}

/** Projects that count as a segment's references: an explicit list in Settings, else a match on business type or name. */
export function segmentProjects(segment, projects, settings) {
  const seg = (settings.segments || []).find((s) => s.key === segment);
  if (!seg) return projects;
  if (seg.projectIds?.length) return projects.filter((p) => seg.projectIds.includes(p.id));
  const re = safeRegex(seg.businessTypeMatch);
  if (!re) return projects;
  return projects.filter((p) => re.test(p.businessType) || re.test(p.name));
}

export async function loadCatalog({ segment, projectIds, settings }) {
  const { ProjectWorkItem, AutomationGroup } = wf();
  const all = await listProjects();
  const projects = projectIds?.length ? all.filter((p) => projectIds.includes(p.id)) : segmentProjects(segment, all, settings);
  const ids = projects.map((p) => p.id);
  const names = new Map(projects.map((p) => [p.id, p.name]));
  const [items, groups] = await Promise.all([
    ProjectWorkItem.find({ project: { $in: ids }, active: { $ne: false } })
      .select('title category software weeklyHours frequency automationStatus automationApp links project responsible').lean(),
    AutomationGroup.find({ _id: { $in: ids } }).lean(),
  ]);
  const appsByProject = Object.fromEntries(groups.map((g) => [String(g._id), (g.links || []).map((l) => ({ name: l.name, url: l.url }))]));
  return {
    projects,
    items: items.map((i) => ({ ...i, _id: String(i._id), project: String(i.project), projectName: names.get(String(i.project)) || '', code: automationCode(i) })),
    appsByProject,
  };
}

/** Rough weekly hours from Workflow's free-text field ("2:30", "1.5 hr", "10 hr weekly"). */
export function parseHours(v) {
  const s = String(v || '');
  const hm = s.match(/(\d+):(\d{2})/);
  if (hm) return Number(hm[1]) + Number(hm[2]) / 60;
  const n = s.match(/(\d+(?:\.\d+)?)/);
  return n ? Number(n[1]) : 0;
}
