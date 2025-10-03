# PLAN.md — QLever SPARQL Endpoint Manager

> **First task for CLINE:**  
> 1) Open this `PLAN.md`. 2) Use it as the single source of truth for tasks/specs. 3) Update it whenever requirements change (append a dated “Changes” entry and adjust checklists/acceptance criteria).

---

## 1) Project Overview

Build a **Node.js + React** GUI app that lets users **spin up and manage a local SPARQL endpoint** powered by **QLever**.

**What it does:**
- Accepts one or more `.nt` or `.ttl` files (or a folder).
- One-click **Index + Start** to run a QLever endpoint.
- **Dashboard**: running/stopped state, RAM/CPU usage, triple count, dataset path.
- **Query Console**: embedded SPARQL editor (existing UI), run queries, view results.
- **Query History**: per-endpoint, persisted locally.
- **QLever bootstrap**: Automatically clones and builds QLever from source on first run.
- **Native execution**: Runs QLever binaries directly as child processes (no Docker required).

---

## 2) Scope & Goals

- **Must-have**
  - React GUI + Node backend (Express).
  - File/folder selection for RDF data (`.nt`, `.ttl`) — assume valid input.
  - Automated QLever setup (first run): pull Docker image and/or clone repo.
  - Start/stop endpoint from the UI.
  - Resource stats (RAM, CPU) and **triple count**.
  - Integrated query editor (embed existing tool) + **query history**.
  - Single command `npm run dev` (dev) and `npm start` (prod) to launch the app.

- **Nice-to-have (later)**
  - Native (non-Docker) QLever build & runner.
  - Real-time indexing logs in UI.
  - Multi-dataset management (named slots).
  - Download results (CSV/JSON), saved queries, snippets.
  - Advanced autocompletion via QLever-UI.

- **Out of scope (for MVP)**
  - RDF validation / transformation.
  - Multi-tenant / auth.
  - Remote deployments.

---

## 3) Tech Stack

- **Frontend:** React + Vite, TypeScript, minimal UI lib (plain CSS).
- **Backend:** Node.js (Express), TypeScript.
- **QLever:** **Native binaries** cloned and built from https://github.com/ad-freiburg/qlever. Runs as child processes.
- **SPARQL UI:** Simple embedded editor with results table.
- **Persistence:** Local JSON files (query history & settings) under app data dir.
- **Prerequisites:** Git, C++ compiler (g++ or clang), CMake, Make

---

## 4) High-Level Architecture

```
┌───────────────────────┐        HTTP (REST / WS)       ┌──────────────────────┐
│       React UI        │  <──────────────────────────>  │      Node/Express    │
│  - Setup wizard       │                                │  - API: start/stop   │
│  - Dashboard          │                                │  - Docker/native ctl │
│  - Query console      │                                │  - Stats + health    │
└─────────┬─────────────┘                                └─────────┬────────────┘
          │                                                                │
          │                                                        ┌───────▼───────────┐
          │                                                        │   QLever (Docker) │
          │                                                        │ - IndexBuilder    │
          │                                                        │ - SPARQL Server   │
          │                                                        └────────┬──────────┘
          │                                                                 │
          │                                                         Port (7001 default)
          │                                                                 │
          └───────────────────────── Query traffic ──────────────────────────┘
```

---

## 5) Repository Structure

```
qlever-manager/
├─ PLAN.md
├─ README.md
├─ package.json           # root scripts (dev: concurrently client+server)
├─ /client                # React app
│  ├─ package.json
│  ├─ src/
│  │  ├─ pages/{Setup,Dashboard,Query}.tsx
│  │  ├─ components/{FilePicker,StatusCard,QueryEditor,History}.tsx
│  │  ├─ lib/api.ts
│  │  └─ state/*
│  └─ public/
├─ /server                # Node/Express backend
│  ├─ package.json
│  ├─ src/
│  │  ├─ index.ts         # app bootstrap
│  │  ├─ routes/{control,query,status}.ts
│  │  ├─ services/qlever-docker.ts
│  │  ├─ services/qlever-native.ts   # (later)
│  │  ├─ services/stats.ts
│  │  ├─ services/history.ts
│  │  └─ types.ts
│  └─ data/
│     ├─ indices/         # generated indices
│     └─ config.json      # persisted settings
└─ /scripts               # helper shell scripts (optional)
```

---

## 6) Commands

- **Dev:** `npm run dev` → runs client + server with live reload.
- **Prod:** `npm install && npm run build && npm start`
- **Server only:** `npm --prefix server start`
- **Client only:** `npm --prefix client start`

---

## 7) Backend API (Draft)

- `POST /api/endpoint/start`
  - body: `{ files: string[], folder?: string, port?: number }`
  - action: build index (Docker) then run server container (detached).
  - response: `{ status: 'indexing' | 'running', endpointUrl }`

- `POST /api/endpoint/stop`
  - body: `{}` (stops container/process)
  - response: `{ status: 'stopped' }`

- `GET /api/status`
  - response: `{ running: boolean, phase: 'idle'|'indexing'|'running'|'error', port, datasetPath, triples, cpu, memMB, uptimeSec }`

- `POST /api/query`
  - body: `{ query: string }`
  - action: proxy to QLever endpoint, return JSON results
  - response: `{ head, results } | { error }`

- `GET /api/history`
  - response: `{ items: { query:string, ts:number }[] }`

- `POST /api/history/add`
  - body: `{ query:string }` → persists to local JSON (per dataset)

---

## 8) QLever Integration (Native)

- **First-time Setup**
  - Clone QLever repo to `server/qlever-repo/`
  - Run CMake build process
  - Binaries: `IndexBuilderMain`, `ServerMain`

- **Indexing**
  - Concatenate input files into single `.nt` file
  - Run `IndexBuilderMain` as child process with:
    - `-i` input file path
    - `-F ttl` (format)
    - `-f` index output prefix
    - `-l` (externalize long literals)
  - Monitor stdout/stderr for progress

- **Server**
  - Run `ServerMain` as child process with:
    - `-i` index prefix
    - `-p` port (default 7001)
  - Keep process PID for stop/stats
  - Detach with stdio: 'ignore' for background running

- **Triples Count**
  - After server up, query: `SELECT (COUNT(*) AS ?c) WHERE { ?s ?p ?o } LIMIT 1`
  - Cache result; refresh on demand

- **Stats**
  - Use Node.js `pidusage` package for CPU/MEM stats from process PID

---

## 9) Frontend Features

### 9.1 Setup
- Pick **files** and/or **folder** (multi-select). Show chosen paths.
- Optional port (default `7001`). Start button.
- Show “first run” note if pulling image.

### 9.2 Dashboard
- Status pill: **Running / Stopped / Indexing / Error**.
- Endpoint URL, dataset path.
- Stats: **Triples**, **RAM**, **CPU**, **Uptime** (auto-refresh every 3–5s).
- Buttons: **Stop**, **Open Query Console**, **Recount Triples**.

### 9.3 Query Console
- **Editor**: embed QLever UI (iframe) or fallback **YASGUI/simple editor**.
- **Run** button (Ctrl/Cmd+Enter).
- Results table (bindings).
- **History** panel: last N queries; click to load; clear all.

---

## 10) Error Handling

- Docker unavailable → clearly prompt user to install Docker; offer native mode when available.
- Indexing failure → surface last N log lines; keep UI in recoverable state.
- Port in use → suggest alternate port; retry.
- Oversized inputs → show guidance (use CLI or split).

---

## 11) Milestones & Acceptance Criteria

### M0 — Repo & Plan
- [x] Repo skeleton (`client`, `server`, root `PLAN.md`, `README.md`).
- [x] Root scripts to run both apps.
- **Done when** `npm run dev` shows a placeholder UI and server health route responds. ✅ COMPLETED

### M1 — Docker Control & Start/Stop
- [x] Server endpoints: `/api/endpoint/start|stop|status`.
- [x] Pull QLever image on first run; detect Docker.
- [x] Index + run server on sample data.
- **Done when** we can start/stop QLever from UI and hit `/?query=...` successfully. ✅ COMPLETED (Backend ready)

### M2 — UI Setup & Dashboard
- [x] File/folder picker; Start action wired.
- [x] Dashboard with live **running/stopped** and **stats**.
- **Done when** dashboard updates every few seconds with MEM/CPU and shows endpoint URL. ✅ COMPLETED

### M3 — Query Console (+ History)
- [x] Embedded editor (iframe QLever UI or local editor).
- [x] `/api/query` proxy + table render.
- [x] Local persisted **history** (append on run, click-to-restore).
- **Done when** users can run queries and revisit them from history after reload. ✅ COMPLETED

### M4 — Polish & Docs
- [ ] Error states, toasts, disable buttons while busy.
- [ ] README with prerequisites (Docker), quickstart, screenshots.
- [ ] Plan/tech debt review; backlog next steps (native mode, logs).
- **Done when** a fresh user can follow README and complete the flow end-to-end.

---

## 12) Implementation Notes

- **Merging multiple files:** For large datasets, avoid reading into memory; stream-concatenate to a temp `.nt` (or configure QLever to ingest multiple inputs if supported).
- **Permissions:** On Linux, consider running container with user mapping (`-u $(id -u):$(id -g)`) to avoid root-owned index files.
- **CORS:** Prefer backend proxy for queries to avoid cross-origin headaches.
- **Persistence paths:** Store under `server/data/` (configurable). Keep indices between runs.

---

## 13) Future Enhancements (Backlog)

- Native (non-Docker) runner: clone/build QLever locally; toggle in settings.
- Real-time indexing log stream (WebSocket).
- Multi-dataset slots & switcher; per-dataset query history.
- Downloads: CSV/TSV/JSON, saved named queries.
- Themeable UI; dark mode; keyboard shortcuts; examples gallery.

---

## 14) References

- QLever (project): https://github.com/ad-freiburg/qlever  
- QLever UI: https://github.com/ad-freiburg/qlever-ui  
- YASGUI (alternative SPARQL editor): https://github.com/TriplyDB/YASGUI

---

## 15) Changes

- **2025-10-01**: Initial plan drafted (GUI manager, Docker-first, integrated query UI, history, dashboard with stats/triples).
- **2025-02-10**: M0 completed - Repository skeleton created with React + Vite frontend and Node + Express backend. Both servers running successfully.
- **2025-02-10**: M1 completed - Backend API fully implemented with Docker control, query execution, stats tracking, and history management. All routes wired up and ready.
- **2025-02-10**: M2 & M3 completed - Full React UI implemented with Setup wizard, Dashboard with live stats, and Query console with history. All pages integrated and functional.
- **2025-02-10**: **PIVOT TO NATIVE** - Attempted native QLever binaries but encountered ARM64 architecture incompatibility issues.
- **2025-02-10**: **PIVOT BACK TO DOCKER** - Reverting to Docker approach. Docker handles cross-architecture builds automatically and is the recommended deployment method for QLever.
- **2025-02-10**: **ARM64 NATIVE SUPPORT CONFIRMED** - Verified that QLever provides native ARM64 Docker images:
  - No platform specification needed - Docker automatically pulls the correct architecture
  - Native ARM64 (Apple Silicon) support for optimal performance without emulation
  - Native x86_64/amd64 support on Intel systems
  - Updated README.md to clarify native ARM64 support
  - Simplified `qlever-docker-simple.ts` to use Docker's automatic platform detection
  - Application works seamlessly across all architectures
- **2025-03-10**: **MULTI-INSTANCE ARCHITECTURE** - Major refactoring to support multiple concurrent QLever instances:
  - Replace single global state with Instance Registry (Map-based with disk persistence)
  - Each instance has unique ID, name, port, container, and can be started/stopped independently
  - Persisted instances can be resurrected without rebuilding indexes (reuses existing index files)
  - New instance-aware API routes: `/api/instances/*`
  - Frontend routing with React Router: instances list, instance details, create new instance
  - Per-instance query history and stats
  - Port management to avoid conflicts

---

## 16) Multi-Instance Architecture Details

### Instance Model
Each instance has the following properties:
```typescript
interface Instance {
  id: string;                    // Unique identifier (UUID)
  name: string;                  // User-friendly name
  status: 'stopped' | 'indexing' | 'running' | 'error';
  containerId: string | null;    // Docker container ID (null when stopped)
  port: number;                  // Server port (7001, 7002, etc.)
  datasetPath: string;           // Path to index files
  createdAt: number;             // Timestamp
  lastStarted?: number;          // Last start timestamp
  error?: string;                // Error message if status is 'error'
  triples?: number;              // Cached triple count
}
```

### Instance Lifecycle
1. **Create**: Upload files → build index → start container → persist metadata
2. **Stop**: Stop container, keep index files and metadata
3. **Start/Resume**: Restart container using existing index (no rebuild needed!)
4. **Delete**: Stop container → remove index files → delete metadata

### Backend Changes
- **Instance Registry Service** (`server/src/services/instance-registry.ts`)
  - In-memory Map of instances
  - Load/save to JSON file (`server/data/instances.json`)
  - CRUD operations: create, get, list, update, delete

- **Multi-Instance Docker Service** (`server/src/services/instance-manager.ts`)
  - Build index for new instance
  - Start/stop specific instance by ID
  - Resume stopped instance (reuse existing index)
  - Get stats for specific instance
  - Port conflict detection

- **Updated API Routes** (`server/src/routes/instances.ts`)
  ```
  POST   /api/instances              - Create new instance
  GET    /api/instances              - List all instances
  GET    /api/instances/:id          - Get instance details
  POST   /api/instances/:id/start    - Start/resume instance
  POST   /api/instances/:id/stop     - Stop instance
  DELETE /api/instances/:id          - Delete instance
  GET    /api/instances/:id/stats    - Get instance stats
  POST   /api/instances/:id/query    - Query specific instance
  GET    /api/instances/:id/history  - Get query history for instance
  POST   /api/instances/:id/history  - Add query to instance history
  ```

### Frontend Changes
- **React Router** (`client/src/App.tsx`)
  ```
  /                      → Redirect to /instances
  /instances             → InstancesList.tsx (all instances)
  /instances/new         → CreateInstance.tsx (create form)
  /instances/:id         → InstanceDetails.tsx (single instance view)
  ```

- **New Components**
  - `InstancesList.tsx`: Table/cards of all instances with quick actions
  - `CreateInstance.tsx`: Form to create new instance (name, files, port)
  - `InstanceDetails.tsx`: Full dashboard for single instance (stats, query console, actions)
  - `InstanceCard.tsx`: Reusable card component for instance display
  - `PortPicker.tsx`: Port selection with availability check

### Persistence Strategy
- Instance metadata stored in `server/data/instances.json`
- Index files stored in `server/data/indices/{instanceId}/`
- Query history stored in `server/data/history/{instanceId}.json`
- On server restart: load instances from JSON, check Docker containers, sync state

### Port Management
- Default port range: 7001-7100
- Auto-assign next available port when creating instance
- Validate port availability before starting instance
- Display port conflicts in UI

### Migration Strategy
- Existing single-instance setup becomes "default" instance
- New multi-instance routes coexist with legacy routes initially
- Gradual frontend migration to new routes
- Deprecate old routes in future version

---

## 17) Updated Milestones

### M5 — Multi-Instance Backend (NEW)
- [ ] Create Instance model and types
- [ ] Implement Instance Registry service with persistence
- [ ] Create Instance Manager service (Docker operations per instance)
- [ ] Implement new `/api/instances/*` routes
- [ ] Port management and conflict detection
- [ ] Migration: convert existing state to instance model
- **Done when** backend can create, list, start, stop multiple instances via API

### M6 — Multi-Instance Frontend (NEW)
- [ ] Add React Router to project
- [ ] Create InstancesList page (table with all instances)
- [ ] Create CreateInstance page (form to create new instance)
- [ ] Create InstanceDetails page (single instance dashboard + query console)
- [ ] Update API client for new instance routes
- [ ] Navigation between pages
- **Done when** user can create, view, and manage multiple instances from UI

### M7 — Instance Resurrection & Polish (NEW)
- [ ] Test stop/start cycle (instance resumes without rebuild)
- [ ] Handle server restart (reload instances from disk)
- [ ] Error handling for all instance operations
- [ ] Loading states and progress indicators
- [ ] Confirmation dialogs for destructive actions (delete)
- [ ] Update README with multi-instance usage
- **Done when** instances persist across restarts and can be resumed without rebuilding
