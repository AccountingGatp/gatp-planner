import { Router } from 'express';
import { ah, HttpError } from '../auth.js';
import { getSettings } from '../models/planner.js';
import { listProjects, loadCatalog, segmentProjects, parseHours } from '../services/catalog.js';
import { findApp, resolveHybrid } from '../../../shared/hybrid.js';
import { getWorkflowCatalog } from '../services/workflow-data.js';

const r = Router();
const ids = (v) => String(v || '').split(',').map((s) => s.trim()).filter((s) => /^[0-9a-f]{24}$/i.test(s));

r.get('/catalog/projects', ah(async (req, res) => {
  const projects = await listProjects();
  const { settings } = await getSettings();
  res.json(req.query.segment ? segmentProjects(req.query.segment, projects, settings) : projects);
}));

r.get('/catalog/segments', ah(async (_req, res) => {
  const { settings } = await getSettings();
  const projects = await listProjects();
  const { items } = await getWorkflowCatalog(projects.map((p) => p.id));
  const out = settings.segments.map((s) => {
    const ps = segmentProjects(s.key, projects, settings);
    const ids = new Set(ps.map((p) => p.id));
    const tasks = items.filter((i) => ids.has(String(i.project)));
    const automated = tasks.filter((i) => i.automationStatus === true).length;
    return { key: s.key, name: s.name, projects: ps, tasks: tasks.length, automated, notAutomated: tasks.length - automated };
  });
  res.json(out);
}));

// Master tasks with their automation code, SOP links and app.
r.get('/catalog/tasks', ah(async (req, res) => {
  const { settings } = await getSettings();
  const { items, appsByProject, projects } = await loadCatalog({ segment: req.query.segment, projectIds: ids(req.query.projects), settings });
  const code = req.query.code;
  const rows = items.filter((i) => !code || i.code === code).map((i) => {
    const app = i.code === 'A' ? findApp(i, appsByProject[i.project] || []) : null;
    return { id: i._id, title: i.title, category: i.category || '', software: i.software || '', project: i.project, projectName: i.projectName,
      code: i.code, weeklyHours: i.weeklyHours || '', frequency: i.frequency || '', responsible: i.responsible || '',
      links: i.links || [], app };
  }).sort((a, b) => a.projectName.localeCompare(b.projectName) || a.title.localeCompare(b.title));
  res.json({ projects, apps: appsByProject, tasks: rows });
}));

// Automation gap list: tasks not yet automated, biggest weekly hours first.
r.get('/catalog/gaps', ah(async (req, res) => {
  const { settings } = await getSettings();
  const { items } = await loadCatalog({ segment: req.query.segment, settings });
  const rows = items.filter((i) => i.code === 'YTA').map((i) => ({ id: i._id, title: i.title, projectName: i.projectName, software: i.software || '',
    weeklyHours: i.weeklyHours || '', hours: parseHours(i.weeklyHours) })).sort((a, b) => b.hours - a.hours);
  res.json(rows);
}));

r.post('/hybrid/resolve', ah(async (req, res) => {
  const { tasks, settings } = await getSettings();
  const segment = req.body?.segment;
  if (!segment && !req.body?.projectIds?.length) throw new HttpError(400, 'Choose a segment first');
  const catalog = await loadCatalog({ segment, projectIds: (req.body?.projectIds || []).filter((s) => /^[0-9a-f]{24}$/i.test(s)), settings });
  const portals = (req.body?.portals || []).map(String).slice(0, 30);
  const decisions = resolveHybrid({ tasks, items: catalog.items, appsByProject: catalog.appsByProject, portals, settings });
  res.json({ decisions, projects: catalog.projects.map((p) => ({ id: p.id, name: p.name })), taskCount: catalog.items.length });
}));

export default r;
