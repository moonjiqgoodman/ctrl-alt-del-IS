# ILMU Audit System

A database-driven tool inventory, outstation dispatch, site readiness audit, and document management system built with **Next.js (App Router)**, **React**, **TypeScript**, **shadcn/ui**, **Tailwind CSS**, and **MySQL**.

---

## Key Features

### 1. Executive Audit Dashboard (`/`)
- **Live KPI Cards:** Tracks total tool units (available vs. total stock), active outstation dispatches, site readiness status (`complete` vs. `incomplete`), and total audit log entries.
- **Outstation Dispatches Overview:** Quick summary of active and recent field dispatches with departure/expected return dates, destinations, and Person in Charge (PIC).
- **Tool Stock by Category:** Interactive bar chart breaking down `Available`, `Outstation`, and `Maintenance / Missing` stock across categories (*Power & Drilling*, *Testing & Meters*, *Cabling & Network*, *Ladders & PPE*).
- **Inventory Availability Highlights:** Visual utilization and availability breakdown per tool asset (`TL-001`, `TL-002`, etc.) with storage location tooltips.
- **Sites & Reported Issues:** Live feed of site statuses and reported field issues.

### 2. Tool Inventory (`/tools`)
- Categorized inventory tracking (`tool_categories` and `tools`) with serialized and bulk quantity support (`total_qty`, `available_qty`).
- Real-time status monitoring (`available`, `partial_out`, `on_outstation`, `maintenance`, `missing`) and condition tracking (`good`, `fair`, `damaged`, `retired`).

### 3. Outstation Dispatch (`/outstation`)
- **Dispatch Creation & Live Slip Preview:** Select tools from available inventory, assign a destination site and PIC, and preview the printable dispatch slip in real time.
- **Transactional Checkout:** Confirming a dispatch atomically inserts records into `outstation_dispatches` and `dispatch_items`, decrements `tools.available_qty`, updates tool statuses, and records entries in `audit_logs`.
- **Dispatch History (`OutstationList`):** Browse previous dispatches and load any dispatch slip back into the preview/print view.

### 4. Site Audit & Readiness (`/sites`)
- Track project site readiness (`complete` or `incomplete`).
- Log site problems (`site_problems`) with titles, detailed reasons, and uploaded photographic evidence (`/uploads/site-issues/...`).

### 5. Read-Only File Manager (`/file-manager`)
- Database-backed document and evidence explorer organized into virtual folders:
  - **Site Issues:** Displays uploaded site problem images from `site_problems`.
  - **Outstation Dispatches:** Generates viewable and printable dispatch PDF slips from `outstation_dispatches` and `dispatch_items`.
  - **Audit Logs:** Displays tool movement and audit trail entries from `audit_logs`.
- Supports Grid/List view switching, folder filtering, search, starring, and inline PDF/image previewing without destructive CRUD actions.

### 6. Authentication & User Management (`/login`, `/users`)
- Session-based authentication with role-based access (`technician`, `site_supervisor`) and team assignments (`Field Ops`, `Site Supervision`).
- Keyboard-accessible sidebar navigation (`⌘J` / `Ctrl+J` quick menu search).

---

## Tech Stack

- **Framework:** Next.js (App Router, Server Components & Server Actions)
- **Language:** TypeScript
- **UI & Styling:** Tailwind CSS, shadcn/ui, Lucide Icons, Recharts
- **Forms & Validation:** React Hook Form, Zod
- **Database:** Supabase (PostgreSQL, `pg`)

---

## Database Schema (`tool_audit_db`)

The application connects to a PostgreSQL database defined in `supabase/schema.sql`, consisting of the following core tables:

| Table | Purpose |
| :--- | :--- |
| `users` | Registered technicians and site supervisors (`id`, `name`, `email`, `password_hash`, `role`, `team_id`). |
| `teams` | Operational teams (e.g., `Field Ops`, `Site Supervision`). |
| `tool_categories` | Equipment classifications (e.g., `Power & Drilling`, `Testing & Meters`). |
| `tools` | Master inventory of tools and kits (`asset_code`, `total_qty`, `available_qty`, `status`, `storage_location`). |
| `outstation_dispatches` | Field deployment headers (`dispatch_code`, `project_name`, `destination`, `pic_user_id`, `depart_date`, `expected_return_date`, `status`). |
| `dispatch_items` | Line items checked out per dispatch (`dispatch_id`, `tool_id`, `qty_out`, `qty_returned`, `qty_missing`). |
| `sites` | Project locations and readiness states (`site_name`, `address`, `default_pic_user_id`, `status`). |
| `site_problems` | Issue reports and image attachments linked to `sites.id`. |
| `audit_logs` | Immutable audit trail of checkouts, returns, spot audits, and maintenance events. |

---

## Project Structure

```text
src/
├── app/
│   ├── (dashboard)/
│   │   ├── page.tsx                  # Main IILMU Audit Dashboard
│   │   ├── tools/                    # Tool inventory management
│   │   ├── outstation/               # Outstation dispatch form, slip preview & dispatch list
│   │   ├── sites/                    # Site readiness & problem reporting
│   │   ├── file-manager/             # Read-only DB file, image & PDF slip viewer
│   │   └── users/                    # User & team management
│   └── login/                        # Authentication page & login form
├── components/
│   ├── sidebar/                      # AppSidebar, NavMain, NavUser, SearchDialog
│   └── ui/                           # shadcn/ui primitives
├── lib/
│   ├── db.ts                         # PostgreSQL (Supabase) connection pool
│   └── current-user.tsx              # Active session user helper
└── navigation/
    └── sidebar/sidebar-items.ts      # Sidebar navigation configuration
```

---

## Getting Started

### Prerequisites
- **Node.js** 18.18+ or 20+
- A **Supabase** project (or any PostgreSQL 15+)

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` and fill in:

```env
DATABASE_URL=your Supabase "Session pooler" connection string
SESSION_SECRET=any long random text
QR_LOGIN_SECRET=another long random text
```

Never commit `.env.local`.

### 3. Create the Database
For a new, empty Supabase project:

```bash
node scripts/setup-database.mjs supabase/schema.sql
```

If your team already shares a Supabase project, skip this step.

### 4. Run the Development Server
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser and sign in with your registered user credentials.

---

## Git Workflow Notes
- Local uploaded files under `public/uploads/` are stored on disk and referenced by relative URL in `site_problems.image_url`. Consider adding `public/uploads/*` (with a `.gitkeep`) to `.gitignore` if you do not want test uploads tracked in version control.
