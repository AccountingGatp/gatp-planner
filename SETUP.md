# GATP Planner – setup guide

GATP Planner scopes a new client and turns their documents into a three-tier timeline (Automation, Manual, Hybrid).
It follows the client from first enquiry to an accepted proposal and a handover pack for the team.

The Planner reads accounts, projects, the Master Task List, Automations, and Daily Work availability through Workflow's read-only API. It saves its own records to `gatp_planner`.

---

## 1. What is in the zip

| Folder | What it is |
|---|---|
| `client/` | React + Vite website. Reads client files **in the browser**; files are never uploaded. |
| `client/public/board.html` | Your Bookkeeping Board Builder (OS Board), served at `/board.html`. |
| `server/` | Node + Express API, Mongoose models, Google sign-in, OpenAI call. |
| `server/sample/` | Demo data shaped exactly like Workflow's collections, for local testing. |
| `shared/` | The rules used by both sides: counting (statements vs GL), the three tiers, Hybrid lookup, deadline and capacity. |
| `vercel.json`, `server/src/app.js` | Vercel Services configuration and Express entry point. |

## 2. Decisions taken for version 1 (change any of them later)

1. **Convert to client = handover pack.** On acceptance the app produces notes, a task list with SOP and app links, and an OS settings file for the Board Builder. The TL creates the client in Workflow. The app does not write into Workflow.
2. **Emails are written, not sent.** The app writes the document request and the proposal; you copy them into Gmail or the Workflow mail thread. Internal hours never appear in client emails.
3. **Who can sign in:** Workflow roles `super_admin`, `manager`, `admin` (setting `PLANNER_ROLES`).
   **Who sets the price and approves:** Super Admins plus the emails in `APPROVER_EMAILS` (put Nikhar sir's email there).
   **Who changes the minutes and segments (Settings page):** Super Admins and managers.
4. **AI:** OpenAI, only for statements the browser cannot read (scanned PDFs, photos). It asks for confirmation before sending a file.

---

## 3. Try it on your computer (about 10 minutes)

Needs Node.js 20 or newer.

```bash
cd gatp-planner
npm run install:all
cp server/.env.example server/.env      # leave WORKFLOW_MONGODB_URI empty for now; DEV_LOGIN=true is already set
npm run dev:server                      # API on http://localhost:4100 (in-memory MongoDB + demo data)
npm run dev:client                      # in a second terminal: website on http://localhost:5174
```

Open http://localhost:5174 and sign in with **owner@demo.test**. Other demo accounts: `manager@demo.test`, `tl@demo.test`.
`emp.a@demo.test` is an employee, so the app refuses it (as it should).

The first `dev:server` downloads a MongoDB binary for the in-memory database (needs internet).

### Try it with your real Workflow data, still on your computer

Export a few collections and drop the files into `server/sample/` (they replace the demo files with the same name):

```bash
# Workflow database
mongoexport --uri "<WORKFLOW URI>" --collection users              --jsonArray --out server/sample/users.json
mongoexport --uri "<WORKFLOW URI>" --collection clients            --jsonArray --out server/sample/clients.json
mongoexport --uri "<WORKFLOW URI>" --collection clientprojects     --jsonArray --out server/sample/clientprojects.json
mongoexport --uri "<WORKFLOW URI>" --collection project_work_items --jsonArray --out server/sample/project_work_items.json
mongoexport --uri "<WORKFLOW URI>" --collection automation_groups  --jsonArray --out server/sample/automation_groups.json
# Daily Work database (default name workflow_daily_work)
mongoexport --uri "<DAILY WORK URI>" --collection leave             --jsonArray --out server/sample/daily/leave.json
mongoexport --uri "<DAILY WORK URI>" --collection work_distribution --jsonArray --out server/sample/daily/work_distribution.json
```

Do not commit these files: they contain real names and emails. `server/sample/*.json` from your export should stay on your computer.

Or point the app straight at Atlas: fill in the database settings in `server/.env` (section 4) and restart.

---

## 4. Workflow API and Planner database

For production, enable the read-only Planner API in the Workflow Vercel project with `WORKFLOW_PLANNER_API_KEY`. Generate a random secret with `openssl rand -hex 32` and use the same value in both Vercel projects. Add these variables to the `gatp-planner` project:

| Variable | Value |
|---|---|
| `WORKFLOW_API_URL` | Workflow production origin, for example `https://workflow.gatpsolutions.com` |
| `WORKFLOW_PLANNER_API_KEY` | The secret saved in Workflow |
| `WORKFLOW_PROPOSAL_API_KEY` | Separate secret configured in both projects for client proposal links |
| `PLANNER_MONGODB_URI` | Atlas connection string for a user with `readWrite` access to `gatp_planner`. `PLANNER_MONGODB_URL` is also accepted in API mode. |
| `PLANNER_DB_NAME` | Defaults to `gatp_planner` |

Deploy Workflow first, then deploy Planner. The Planner API supplies account checks, the employee roster, project and automation data, and availability from Daily Work. In API mode, `WORKFLOW_MONGODB_URI` and other Workflow database settings are unnecessary in Planner.

### Direct database access for existing setups

Atlas → **Database Access** → Add New Database User. Create **two** users:

| User | Built-in role | On database | Used as |
|---|---|---|---|
| `planner_read` | `read` | Workflow's database (the one in Workflow's `MONGODB_URI`) | Workflow data |
| | `read` | `workflow_daily_work` (or Workflow's `DAILY_WORK_DB_NAME`) | Leave, work distribution |
| `planner_app` | `readWrite` | `gatp_planner` | This app's own data |

Use "Specific Privileges" when adding the roles so each user only gets those databases.
Network Access already allows `0.0.0.0/0` for Workflow on Vercel, so nothing changes there.

Settings (in `server/.env` locally, in Vercel for production):

| Variable | Value |
|---|---|
| `WORKFLOW_MONGODB_URI` | connection string of `planner_read` |
| `WORKFLOW_DB_NAME` | only if the database name is not in that string (copy Workflow's `WORKFLOW_MONGODB_DB_NAME` if it has one) |
| `DAILY_WORK_DB_NAME` | `workflow_daily_work` unless Workflow uses another name |
| `PLANNER_MONGODB_URI` | connection string of `planner_app` |
| `PLANNER_DB_NAME` | `gatp_planner` |

## 5. Sign-in

For temporary password testing, first enable **Vercel Authentication → All Deployments** for `gatp-planner`. Set `PLANNER_TEST_PASSWORD` and `JWT_SECRET` in the protected Vercel project. Test sign-ins use a shared test account, and the Planner saves test prospects and settings in separate collections. Remove `PLANNER_TEST_PASSWORD` and redeploy to end testing and return to Google sign-in and the regular collections. Keep Vercel Authentication enabled while the test password is active.

### Google sign-in

Use the **same** OAuth client as Workflow: Google Cloud → Google Auth Platform → Clients → your Workflow web client →
**Authorized JavaScript origins** → add the planner's address (for example `https://gatp-planner.vercel.app`, and
`http://localhost:5174` for local testing). Then set:

| Variable | Value |
|---|---|
| `GOOGLE_SIGN_IN_CLIENT_ID` | the same client ID as Workflow |
| `ALLOWED_EMAIL_DOMAIN` | your company domain, e.g. `gatpsolutions.com` (optional but recommended) |
| `JWT_SECRET` | a long random string; generate with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `PLANNER_ROLES` | `super_admin,manager,admin` |
| `APPROVER_EMAILS` | Nikhar sir's email (comma separated for more) |

A person can sign in only if their email exists in Workflow's `users`, is active, and has an allowed role.

## 6. OpenAI

| Variable | Value |
|---|---|
| `OPENAI_API_KEY` | your key. Put it only in Vercel / `.env`, never in code or chat. |
| `OPENAI_MODEL` | a model your key can use **that reads images** (needed for scanned statements) |

Without these two, everything works except the "Read with AI" button.

## 7. Put it online (GitHub + Vercel)

1. Create an empty GitHub repo, e.g. `AccountingGatp/gatp-planner`, and push this folder:
   ```bash
   cd gatp-planner && git init && git add . && git commit -m "GATP Planner v1"
   git branch -M main && git remote add origin https://github.com/AccountingGatp/gatp-planner.git && git push -u origin main
   ```
2. Vercel → Add New → Project → import the repo. Keep **Root Directory** at `./`, select **Services**, and choose **Import multi-service project**. The client is served at `/` and the Express API at `/api` on the same domain.
3. Add the Workflow API and Planner database variables from section 4, Google sign-in from section 5, and optional OpenAI variables from section 6. Leave `DEV_LOGIN` unset on Vercel.
4. Deploy. Add the Vercel address to the Google origins (section 5) if you haven't yet.
5. Open the site, sign in, go to **Settings**: check the minutes (ma'am's sheet), and check which Workflow projects belong to each segment.

## 8. Using it, step by step

1. **Prospects → New prospect** when the enquiry email arrives.
2. **Setup** during the meeting: segment, software, period, deadline, payroll, assets, loans, portals.
3. **Client proposal → Other client actions → Draft document request**. Send it and mark the documents requested.
4. **Documents**: drop the GL (Excel/CSV), statements (PDF/CSV/Excel/OFX/QBO) or one ZIP. Check each row, fix account names
   (same name + last 4 digits for every file of an account), tick **Verified**, **Save documents**.
5. **Internal timeline**: review source coverage, pick the delivery method and check minutes per task. Set team size and daily hours for a planning estimate, or check named staff's availability in Workflow. Save and approve one internal timeline. Revisions can be saved as new versions.
6. **Client proposal**: choose the client's monthly expenses band (this sets the Lite / Plus / Premium fees from the approved price table; approvers can agree a different fee), tick the services to offer and star the ones to recommend (the internal timeline pre-selects them: invoices → AR, bills → AP, payroll JEs → Payroll, loans → Loan / Mortgage, portals → settlements and fees), and optionally add a one-time catch-up fee for the backlog. **Create proposal and link** gives a private link and a ready email. Send it and press **Mark email sent**. The client chooses on their own page (plans, "See everything included", add-ons with "How we handle it"). The link accepts one confirmation and stays open 14 days, or until the choose-by date. Their choice appears on the dashboard automatically. If they reply by email instead, use **Record choice for the client**.
7. **Team handover**: build the work plan with the agreed scope from the client's plan and the task hours from the internal timeline. Board Builder is optional for visual SOPs.

Hybrid is only as good as Workflow's tags. Before relying on it, TLs should set **A / YTA / N/A** on every master task and
add each automation app on Workflow's Automations page. The **Automation catalog** page shows how far each segment is.

## 8a. Client links

New proposals are hosted by the Planner itself at `/proposal#<token>`, so no change to Workflow is needed. The token is an HMAC of the proposal (only its hash is stored). Optional settings: `PLANNER_PUBLIC_URL` (the address used in links) and `PROPOSAL_LINK_SECRET` (defaults to `JWT_SECRET`; changing either secret stops existing links working). Proposals already sent with the old Workflow link keep syncing through `WORKFLOW_PROPOSAL_API_KEY` until they are answered or revised.

## 8a2. How the Planner knows which services a client needs

From the verified documents, with the same rules as the internal timeline (no AI):
- **General ledger:** each transaction type is counted. Invoices / sales receipts → AR, bills → AP, bill payments → AP / AP payments, journal entries on payroll accounts → Payroll, entries on loan / note payable / line of credit accounts → Loan (Mortgage for Real Estate), due to / due from accounts → Intercompany.
- **Bank and card statements:** accounts and transactions to categorise → Bank & credit card reconciliation; missing months go into the document request.
- **Setup answers:** used until a GL is verified (payroll runs, loans, sales platforms → settlements and fees, fixed assets).
The Documents step shows this as "What the documents tell us", and the proposal pre-ticks and stars the same services. The team can change any of it before sending.

## 8b. Do we need an AI API?

No, not for the estimate. Counting, the three tiers, Hybrid and pricing are exact rules from the verified Timeline Builder, Board Builder and Client Plans; automation status comes from Workflow's A / YTA / N/A tags. AI (OpenAI, already wired) is only the optional "Read with AI" for scanned statements. The one place AI could help later is suggesting Hybrid matches when Workflow task titles don't share keywords; fixing the keywords in Settings, or adding `automationApp` to Workflow tasks, is cheaper and exact.

## 9. Tests

```bash
npm test
```

Runs the counting, tier, Hybrid, plan pricing, client link and file-reading tests, plus API tests against an in-memory MongoDB (downloads MongoDB the first time).

---

## 10. Known limits of version 1

- **Not tested against a real MongoDB yet.** The build environment could not download MongoDB, so the API tests (`server/test/api.test.js`)
  have not been run. The counting, tiers, Hybrid and file readers are tested (14 tests pass), and every screen was clicked through in a
  browser against a stand-in API. Run `npm test` first and tell me anything that fails.
- Hybrid matches Workflow tasks by keywords (Settings → Time standards → Keywords). Check the "Why" column on the first few clients and adjust keywords.
- Workflow has no task → app link yet, so the app is found by name similarity within the project. Adding an `automationApp` field
  to Workflow's master tasks (name + URL) makes this exact; the planner already reads that field if it exists.
- Old `.xls` files: save as `.xlsx` or `.csv`. GLs must be Excel/CSV (PDF GLs lose their columns).
- PDF statement counts are a best guess (printed totals where the bank prints them, otherwise lines with a date and an amount). Always check before ticking Verified.
- Very large GLs (above roughly 50,000 transactions) can hit Vercel's 4.5 MB request limit when saving. Split by year.
- Work Distribution hours are treated as hours per day when you tick "Subtract hours already assigned". Confirm that is how your team uses them.
- The OS Board is your existing Board Builder page. The planner hands it a settings file; it does not draw the board by itself yet.
