// Hybrid: for each timeline task, find the same task in Workflow's Master Task List
// and use automation minutes only when Workflow marks it automated (code A).
import { DEFAULT_SETTINGS } from './catalog.js';

const clientSpecific = /^client[ -]+specific[ -]+tasks?(?:\s*$|\s*[:–—-])/i;
export const automationCode = (item) => item?.automationStatus === true ? 'A' : clientSpecific.test(item?.title || '') ? 'N/A' : 'YTA';

const STOP = new Set(['automation', 'automated', 'sheet', 'the', 'and', 'for', 'with', 'from', 'into', 'app', 'tool', 'update', 'updation', 'monthly', 'daily', 'weekly']);
const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w));

function scoreItem(task, item, portals) {
  const title = String(item.title || '').toLowerCase();
  const other = [item.category, item.software].join(' ').toLowerCase();
  let score = 0;
  for (const k of task.match || []) {
    if (title.includes(k)) score += 2;
    else if (other.includes(k)) score += 1;
  }
  // The client's portal (Amazon, Shopify…) only strengthens a task that already matches on its own keywords.
  if (score > 0 && (task.key === 'portal_rec' || task.key === 'invoices' || task.key === 'deposits'))
    for (const p of portals) if (p && (title + ' ' + other).includes(p.toLowerCase())) score += 3;
  return score;
}

/** The app card that does this task: an explicit link on the task, else an app in its project whose name shares a word with it. */
export function findApp(item, apps = []) {
  if (item.automationApp?.url) return item.automationApp;
  const mine = new Set(words([item.title, item.software, item.category].join(' ')));
  let best = null, bestHits = 0;
  for (const a of apps) {
    const hits = words(a.name).filter((w) => mine.has(w) || [...mine].some((m) => m.startsWith(w) || w.startsWith(m))).length;
    if (hits > bestHits) { best = a; bestHits = hits; }
  }
  return best;
}

/**
 * @param {object} p
 * @param {object[]} p.tasks           timeline task catalogue
 * @param {object[]} p.items           Workflow master tasks: {_id, title, category, software, automationStatus, links, project, projectName, automationApp?}
 * @param {object}   p.appsByProject   projectId -> [{name, url}]
 * @param {string[]} [p.portals]       client's sales portals (Amazon, Shopify…)
 * @param {object}   [p.settings]
 * @returns {object} key -> decision
 */
export function resolveHybrid({ tasks, items = [], appsByProject = {}, portals = [], settings = DEFAULT_SETTINGS }) {
  const out = {};
  for (const t of tasks) {
    let best = null, bestScore = 0;
    for (const it of items) {
      const s = scoreItem(t, it, portals);
      if (s < 2) continue;
      const better = s > bestScore ||
        (s === bestScore && best && it.automationStatus === true && best.automationStatus !== true) ||
        (s === bestScore && best && (it.automationStatus === true) === (best.automationStatus === true) && (it.links?.length || 0) > (best.links?.length || 0));
      if (!best || better) { best = it; bestScore = s; }
    }
    if (!best) {
      out[t.key] = { tier: 'manual', reason: 'No matching task in Workflow for this segment', flags: ['No SOP or task yet'], sop: [], app: null, match: null };
      continue;
    }
    const code = automationCode(best);
    const sop = (best.links || []).map((l) => ({ label: l.label, url: l.url }));
    const match = { id: String(best._id), title: best.title, project: best.projectName || '', code, software: best.software || '' };
    if (code !== 'A') {
      out[t.key] = { tier: 'manual', reason: `Matched "${best.title}" (${match.project}): status ${code}`, flags: ['Automation candidate'], sop, app: null, match };
      continue;
    }
    const app = findApp(best, appsByProject[String(best.project)] || []);
    if (app) {
      out[t.key] = { tier: 'automation', reason: `Status A · ${app.name}`, flags: [], sop, app: { name: app.name, url: app.url }, match };
    } else {
      const tier = settings.autoWithoutApp === 'manual' ? 'manual' : 'automation';
      out[t.key] = { tier, reason: `Status A, but no app linked (${match.project})`, flags: ['App not linked'], sop, app: null, match };
    }
  }
  return out;
}
