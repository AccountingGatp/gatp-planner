// Three logical databases on the same Atlas cluster:
//   workflow   – Workflow app (READ ONLY): users, clients, projects, master tasks, automation apps
//   daily      – Workflow's Daily Work database (READ ONLY): leave, work distribution
//   planner    – this app's own database (read / write)
import mongoose from 'mongoose';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const conns = {};
let memory = null;

const env = (k, d) => (process.env[k] && process.env[k].trim()) || d;

async function open(uri, dbName) {
  const c = mongoose.createConnection(uri, { dbName, serverSelectionTimeoutMS: 8000, maxPoolSize: 5 });
  await c.asPromise();
  return c;
}

let connecting = null;
// One shared connection attempt: parallel requests on a cold serverless start wait for the same one.
export function connect() {
  connecting ??= doConnect().catch((e) => { connecting = null; throw e; });
  return connecting;
}

async function doConnect() {
  if (conns.planner) return conns;
  if (process.env.WORKFLOW_API_URL || process.env.WORKFLOW_PLANNER_API_KEY) {
    const uri = env('PLANNER_MONGODB_URI', env('PLANNER_MONGODB_URL'));
    if (!uri) throw new Error('PLANNER_MONGODB_URI is required when using the Workflow API');
    const name = env('PLANNER_DB_NAME', 'gatp_planner');
    if (name === env('WORKFLOW_DB_NAME') || name === env('DAILY_WORK_DB_NAME', 'workflow_daily_work')) {
      throw new Error('PLANNER_DB_NAME must be a separate database from Workflow and Daily Work');
    }
    conns.planner = await open(uri, name);
    return conns;
  }
  let workflowUri = env('WORKFLOW_MONGODB_URI');
  let plannerUri = env('PLANNER_MONGODB_URI', workflowUri);
  let dailyUri = env('DAILY_WORK_MONGODB_URI', workflowUri);
  let usingMemory = false;
  if (!workflowUri) {
    if (process.env.VERCEL || process.env.NODE_ENV === 'production') throw new Error('WORKFLOW_MONGODB_URI is not set');
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    memory = await MongoMemoryServer.create();
    workflowUri = plannerUri = dailyUri = memory.getUri();
    usingMemory = true;
    console.log('⚠  No WORKFLOW_MONGODB_URI: using a temporary in-memory MongoDB with the sample data in server/sample.');
  }
  const names = {
    workflow: env('WORKFLOW_DB_NAME', usingMemory ? 'workflow' : undefined),
    daily: env('DAILY_WORK_DB_NAME', 'workflow_daily_work'),
    planner: env('PLANNER_DB_NAME', 'gatp_planner'),
  };
  if (names.planner === names.workflow || names.planner === names.daily)
    throw new Error('PLANNER_DB_NAME must be a separate database from Workflow and Daily Work');
  conns.workflow = await open(workflowUri, names.workflow);
  conns.daily = dailyUri === workflowUri ? conns.workflow.useDb(names.daily, { useCache: true }) : await open(dailyUri, names.daily);
  conns.planner = plannerUri === workflowUri ? conns.workflow.useDb(names.planner, { useCache: true }) : await open(plannerUri, names.planner);
  if (usingMemory) await loadSample();
  return conns;
}

export const db = () => {
  if (!conns.planner) throw new Error('Database not connected');
  return conns;
};

export async function disconnect() {
  for (const c of new Set(Object.values(conns))) await c.close?.().catch(() => {});
  for (const k of Object.keys(conns)) delete conns[k];
  connecting = null;
  if (memory) { await memory.stop(); memory = null; }
}

// Sample data for local development: server/sample/<collection>.json (a JSON array; mongoexport --jsonArray works).
// Files for Daily Work collections go in server/sample/daily/.
async function loadSample() {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'sample');
  const { EJSON } = mongoose.mongo.BSON;
  const load = async (folder, conn) => {
    if (!fs.existsSync(folder)) return;
    for (const f of fs.readdirSync(folder).filter((x) => x.endsWith('.json'))) {
      const name = f.replace(/\.json$/, '');
      const docs = EJSON.parse(fs.readFileSync(path.join(folder, f), 'utf8'), { relaxed: false });
      if (Array.isArray(docs) && docs.length) await conn.collection(name).insertMany(docs);
    }
  };
  await load(dir, conns.workflow);
  await load(path.join(dir, 'daily'), conns.daily);
}
