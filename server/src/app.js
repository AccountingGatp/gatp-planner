import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { connect } from './db.js';
import { authRoutes, requireAuth, jsonOnly, HttpError } from './auth.js';
import catalogRoutes from './routes/catalog.js';
import peopleRoutes from './routes/people.js';
import prospectRoutes from './routes/prospects.js';
import settingsRoutes from './routes/settings.js';
import aiRoutes from './routes/ai.js';
import publicRoutes from './routes/public.js';

export function createApp({ serveClient = false } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true); // Vercel: client links use the public https address
  app.use(express.json({ limit: '4mb' }));
  app.use((req, res, next) => { res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'same-origin'); next(); });
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api', async (_req, _res, next) => { try { await connect(); next(); } catch (e) { next(e); } });
  app.use('/api', jsonOnly);
  app.use('/api/auth', authRoutes);
  app.use('/api/public', publicRoutes);
  app.use('/api', requireAuth, catalogRoutes, peopleRoutes, prospectRoutes, settingsRoutes, aiRoutes);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));

  if (serveClient) {
    const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'client', 'dist');
    if (fs.existsSync(dist)) {
      app.use(express.static(dist));
      app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
    }
  }

  app.use((err, _req, res, _next) => {
    if (err.name === 'VersionError') return res.status(409).json({ error: 'This prospect changed. Refresh and try again.' });
    const status = err.status || (err.type === 'entity.too.large' ? 413 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 && !err.status ? 'Server error' : err.message });
  });
  return app;
}

const app = createApp();

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  app.listen(Number(process.env.PORT) || 4100);
}

export default app;
