# pg_partman Admin Web UI

A web-based administration UI for the PostgreSQL [`pg_partman`](https://github.com/pgpartman/pg_partman) extension (**v5.x** native declarative partitioning), built with **Angular 22.3.0**, **Angular Material**, **Tailwind CSS 4**, and an embedded **Express 5 + `pg`** backend API.

---

## Features

- **Overview Dashboard (`/admin/overview`)**
  - Summary KPIs: managed parent tables, total child partitions, total storage footprint, and default partition row alerts.
  - One-click global `run_maintenance()` (with optional `ANALYZE`).
  - Attention list highlighting tables with non-empty default partitions or disabled automatic maintenance.
- **Partition Sets (`/admin/partitions`)**
  - Searchable and filterable table of all `part_config` entries (control column, type, interval, premake, retention, child count, total size, automatic maintenance status).
  - Quick per-table `run_maintenance()` action.
- **Partition Set Detail (`/admin/partitions/:parentTable`)**
  - **Child Partitions:** Inspects `show_partitions(..., p_include_default := true)` with partition bounds (`pg_get_expr`), total/heap sizes, and estimated live rows (`n_live_tup`), plus a warning banner if the `DEFAULT` partition contains rows.
  - **Configuration:** Edit `part_config` parameters (`partition_interval`, `premake`, `retention`, `retention_keep_table`, `retention_keep_index`, `infinite_time_partitions`, `automatic_maintenance`, `optimize_constraint`, `maintenance_role`, `jobmon`, `inherit_privileges`, `ignore_default_data`). Automatically filters out optional columns absent in older `5.x` minor versions.
  - **Operations:** Run scoped `run_maintenance()`, execute bounded batches of `partition_data_proc()` to migrate default partition rows, and run confirmation-guarded `undo_partition_proc()` batches (requires typing the exact `schema.table` name).
- **Create Partition Set (`/admin/create`)**
  - Wizard for `create_parent()` with automatic discovery of unmanaged declarative partitioned tables (`pg_partitioned_table`).
- **Connection & Environment Info (`/admin/settings`)**
  - Read-only diagnostics for PostgreSQL version, `pg_partman` extension version, `PARTMAN_SCHEMA`, `pg_partman_bgw`, and `pg_cron` status.
- **AI Copilot (`pg_partman Copilot`)**
  - Built-in header drawer powered by **Gemini**, **OpenAI**, or **Anthropic** (configured via `.env`).
  - Reads live `part_config` and health metadata to answer questions, advise on retention/premake settings, and suggest one-click executable actions (`run_maintenance`, `partition_data_proc`, or navigation).

---

## Prerequisites

- **Node.js** `>= 24.0.0`
- **pnpm** (`corepack enable` or `npm install -g pnpm`)
- **PostgreSQL** with **`pg_partman` v5.x** installed

---

## Quick Start

### 1. Install dependencies

```bash
pnpm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and set your PostgreSQL connection details:

```bash
cp .env.example .env
```

```env
# PostgreSQL connection (use DATABASE_URL or individual PG* variables)
DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres
# PGHOST=localhost
# PGPORT=5432
# PGUSER=postgres
# PGPASSWORD=postgres
# PGDATABASE=postgres
# PGSSLMODE=disable

# Schema where pg_partman is installed (default: partman)
PARTMAN_SCHEMA=partman

# Server port for production SSR server
PORT=4000
```

### 3. Run the application

**Development server** (port `3873`):

```bash
pnpm start
```

Open `http://localhost:3873` in your browser.

**Production SSR server** (port `4000` or `PORT` from `.env`):

```bash
pnpm build
node dist/fuse/server/server.mjs
```

Open `http://localhost:4000` in your browser.

### 4. Docker, Docker Compose & Kubernetes

- **Local stack (PostgreSQL + `pg_partman` + UI):**
  ```bash
  docker compose up --build
  ```
- **Build Docker image:**
  ```bash
  docker build -t pgpartman-ui:latest .
  ```
- **Kubernetes (Kustomize):**
  ```bash
  kubectl apply -k k8s/overlays/production
  ```

See [docs/deployment.md](docs/deployment.md) for full Docker build, Docker Compose, and Kustomize customization instructions.

---

## Trying It With a Sample Partitioned Table

If you want to test the UI on a fresh PostgreSQL database with `pg_partman` v5 installed:

```sql
CREATE SCHEMA IF NOT EXISTS partman;
CREATE EXTENSION IF NOT EXISTS pg_partman SCHEMA partman;

CREATE TABLE public.events (
    id bigint GENERATED ALWAYS AS IDENTITY,
    created_at timestamptz NOT NULL DEFAULT now(),
    payload jsonb
) PARTITION BY RANGE (created_at);
```

Once created, open **Create Partition Set** (`/admin/create`) in the UI — `public.events` will appear in the unmanaged partitioned tables dropdown, and you can initialize it with `create_parent()` (e.g. type `range`, control `created_at`, interval `1 day`, premake `4`).

---

## Backend API Endpoints

All API routes are mounted in `src/server.ts` under `/api` before the Angular SSR handler:

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | DB connectivity, PostgreSQL & `pg_partman` version, `bgw` / `pg_cron` status |
| `GET` | `/api/partman/overview` | Aggregated metrics and default-partition / maintenance alerts |
| `GET` | `/api/partman/tables/candidates` | Partitioned tables in `pg_partitioned_table` not yet in `part_config` |
| `GET` | `/api/partman/configs` | All `part_config` rows with child counts and total sizes |
| `POST` | `/api/partman/configs` | Calls `create_parent()` |
| `GET` | `/api/partman/configs/:parentTable` | Single `part_config` and `part_config_sub` details |
| `PATCH` | `/api/partman/configs/:parentTable` | Updates editable `part_config` columns |
| `GET` | `/api/partman/configs/:parentTable/partitions` | Lists child partitions via `show_partitions()` with sizes and row estimates |
| `POST` | `/api/partman/maintenance` | Runs `run_maintenance()` or `run_maintenance_proc()` |
| `POST` | `/api/partman/configs/:parentTable/partition-data` | Runs a bounded batch of `partition_data_proc()` |
| `POST` | `/api/partman/configs/:parentTable/undo` | Runs a bounded batch of `undo_partition_proc()` (requires `confirm: true` and `confirmTable`) |

---

## Security & Safety Notes

- **SQL Safety:** `PARTMAN_SCHEMA` and `schema.table` identifiers are validated against `^[a-zA-Z_][a-zA-Z0-9_]*$` before use, and all scalar values are passed as bound `$1, $2, ...` parameters.
- **Destructive Guard:** `undo_partition_proc()` requires explicit confirmation (`confirm: true` and `confirmTable` matching `parentTable` on the API, plus typing the exact table name in the UI dialog).
- **Internal Tool Assumption:** There is no built-in user login/RBAC; deploy behind a VPN, SSH tunnel, or reverse proxy with authentication if exposed beyond localhost.

---

## Testing & Build

```bash
# Run unit tests (Vitest)
pnpm test --watch=false

# Production build (browser + SSR server)
pnpm build
```

---

## Project Structure

```text
src/
├── server.ts                          # Express 5 SSR entry point + /api mount
├── server/
│   ├── db.ts                          # pg.Pool singleton & health check
│   ├── partman-sql.ts                 # Identifier validation & pg_partman v5 SQL builders
│   └── partman-routes.ts              # Express REST API router
└── app/domains/admin/
    ├── layout/                        # AdminLayout & sidebar navigation
    └── modules/partman/
        ├── partman.types.ts           # Shared TypeScript DTOs
        ├── partman-api.service.ts     # Angular HttpClient service
        ├── routes.ts                  # Feature routes
        └── features/
            ├── overview/              # /admin/overview
            ├── partition-list/        # /admin/partitions
            ├── partition-detail/      # /admin/partitions/:parentTable
            ├── create-parent/         # /admin/create
            └── settings/              # /admin/settings
```

---

## License

Licensed under the [Apache License, Version 2.0](LICENSE.md).
