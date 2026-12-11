# GATP Planner

New-client scoping for GATP Solutions: documents → transaction counts → three-tier timeline (Automation, Manual, Hybrid) → deadline check → proposal → handover.
Reads Workflow's MongoDB (read-only) and keeps its own data in `gatp_planner`.

**Stack:** React (Vite) · Node / Express · MongoDB (Mongoose) · Google Workspace sign-in · OpenAI (scanned statements only) · Vercel.

See **[SETUP.md](SETUP.md)** to run it locally, connect it to Atlas, and deploy.

```bash
npm run install:all
cp server/.env.example server/.env
npm run dev:server   # :4100
npm run dev:client   # :5174, sign in as owner@demo.test
npm test
```
