# InsureSync — Claims Workflow Engine

A B2B insurance-claims platform that ingests unstructured claim documents, runs schema-locked extraction (heuristic engine with optional Groq adapter), routes low-confidence fields into a Human-in-the-Loop review queue, and only commits to the system of record after explicit adjuster approval.

---

## Highlights ✨

- **Schema-locked extraction.** Every field flows through a Zod-validated schema. The model cannot invent fields the schema does not define. Validation failures and any field with confidence below 0.75 are flagged and held for review — never silently committed.
- **Dual extraction engines.** Deterministic regex/heuristic engine ships by default (no API key required). When `GROQ_API_KEY` is set, a Groq adapter is used and falls back to heuristics on any error.
- **Human-in-the-loop.** A field-level review UI lets adjusters approve, edit, or reject every extracted field individually. Claim-level commit is gated until every required field is resolved.
- **Full audit trail.** Every extraction, routing decision, field decision, and commit is recorded immutably. Auditable from a global Audit Log and per-claim trail tab.
- **Role-based access control.** Three roles — `claimant`, `adjuster`, `admin`. Claimants only see their own claims; review/audit are gated to adjusters and admins. Metrics are scoped per role.
- **Operational dashboard.** Total claims, pending review count, HITL rate, average required-field confidence, 14-day intake bar chart, confidence distribution histogram, field-level flag rates, approved payout total, and by-type stats.
- **No silent failures.** Empty docs, ambiguous OCR, mismatched currencies, and schema violations all surface visibly in the review queue.

---

## Tech Stack 🧰

- **Frontend:** React 18, Vite, Tailwind CSS, shadcn/ui, wouter (hash router), TanStack Query
- **Backend:** Express, TypeScript, Drizzle ORM
- **Database:** SQLite (`better-sqlite3`, WAL mode) — flexible fields stored as JSON text columns. Mongo-equivalent shape in a single embedded file (`data.db`).
- **Validation:** Zod schemas in `shared/schema.ts`
- **Auth (demo):** `X-Demo-User` header + in-memory role switcher (no JWT/cookies/localStorage — sandbox-friendly)
- **Tests:** `tsx`-based assertion suite (`script/test-extraction.ts`, 21 cases)

---

## Quick Start ⚡

> **Prerequisites:** Node.js 20+ (works on 18+ but 20 LTS is recommended) and npm 10+.

### Linux / macOS

```bash
cd /path/to/insuresync
npm install
npm run dev
```

Open http://localhost:5000 in a browser.

### Windows (PowerShell or CMD) — `D:\projects\insuresync`

```powershell
cd D:\projects\insuresync
npm install
npm run dev
```

Then open http://localhost:5000.

> The server binds to port `5000`. If the port is taken on Windows, find and free it with `netstat -ano | findstr :5000` then `taskkill /PID <pid> /F`. On Linux/macOS use `lsof -i :5000` then `kill <pid>`.

The first launch automatically:

1. Creates `data.db` in the project root if it does not exist.
2. Runs the embedded migration (`server/storage.ts → ensureSchema`) which creates the `users`, `claims`, and `audit_events` tables.
3. Seeds 6 demo users and 8 sample claims (clean medical, vehicle handwritten, UK property, USD liability, ambiguous OCR, and more).

Refresh the browser on the dashboard — the seed data is visible immediately.

---

## Demo Users

All demo users use password `demo` (the password isn't checked — auth is via the role switcher in the sidebar footer for sandbox use).

| Username             | Role     | Display name      |
| -------------------- | -------- | ----------------- |
| `admin`              | Admin    | Operations Admin  |
| `adjuster.priya`     | Adjuster | Priya Raghavan    |
| `adjuster.daniel`    | Adjuster | Daniel Cole       |
| `claimant.aparna`    | Claimant | Aparna Krishnan   |
| `claimant.catherine` | Claimant | Catherine O'Brien |
| `claimant.lakshmi`   | Claimant | Lakshmi Iyer      |

Switch identities from the sidebar footer — the active role drives sidebar visibility, dashboard scope, and which API endpoints are reachable.

---

## NPM Scripts

| Command          | Purpose                                                                                |
| ---------------- | -------------------------------------------------------------------------------------- |
| `npm run dev`    | Start Express + Vite middleware on port 5000 with HMR (development).                   |
| `npm run build`  | Build the production client (`dist/public`) and bundle the server (`dist/index.cjs`).  |
| `npm start`      | Run the bundled production server (`NODE_ENV=production node dist/index.cjs`).        |
| `npm run check`  | TypeScript type-check the entire repo (no emit).                                       |
| `npm test`       | Run the extraction test suite (21 assertions).                                         |

### Production run

```bash
npm install
npm run build
npm start
# → http://localhost:5000
```

### Production run on Windows

```powershell
cd D:\projects\insuresync
npm install
npm run build
$env:NODE_ENV="production"; node dist/index.cjs
```

---

## Screenshots 🖼️

**Dashboard overview**

![Dashboard](screenshots/DASHBOARD.png)

**Dashboard (lower section)**

![Dashboard bottom](screenshots/DASHBOARD-BOTTOM.png)

**Claims list**

![Claims list](screenshots/CLAIMSPAGE.png)

**Review queue**

![Review queue](screenshots/REVIEW-QUEUE.png)

**Settings (Groq enabled)**

![Settings](screenshots/SETTINGS.png)

**New claim intake**

![New claim](screenshots/NEWCLAIM.png)

---

## Groq LLM Setup 🔑

The heuristic engine works offline and ships green out of the box. You can enable Groq two ways:

### Option 1: Configure in the UI (recommended)

1. Open **Settings → Configure Groq LLM Extraction**.
2. Paste your Groq API key.
3. Click **Enable Groq LLM**.

The backend validates the key and enables the adapter instantly.

### Option 2: Environment variables

```bash
# Linux / macOS
export GROQ_API_KEY="gsk_..."
export GROQ_MODEL="mixtral-8x7b-32768"  # optional, default

# Windows PowerShell
$env:GROQ_API_KEY="gsk_..."
$env:GROQ_MODEL="mixtral-8x7b-32768"
```

Or drop a project-level `.env`:

```
GROQ_API_KEY=gsk_...
GROQ_MODEL=mixtral-8x7b-32768
```

Restart the server. The adapter calls Groq's chat completions API and validates the response against the same Zod schema. Any error (network, schema mismatch, malformed JSON) silently routes the request to the heuristic engine — the system never invents values.

---

## Project Structure

```
insuresync/
├── client/                       # React app (Vite)
│   └── src/
│       ├── components/           # AppShell, Logo, StatusPill
│       ├── contexts/             # IdentityProvider (role switcher)
│       ├── hooks/                # mobile detection, toasts
│       ├── lib/                  # types, query client, utils
│       └── pages/                # Dashboard, Intake, Review Queue, Settings
├── server/                       # Express API
│   ├── extraction.ts             # heuristic + Groq adapters
│   ├── routes.ts                 # API routes
│   ├── storage.ts                # sqlite storage + schema setup
│   ├── groqConfig.ts             # persisted Groq key support
│   └── seed.ts                   # demo data
├── shared/                       # shared types + Zod schemas
├── script/                       # test and build helpers
├── data.db                       # sqlite database
└── about_insuresync.txt          # long-form product spec
```
