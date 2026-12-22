# AB Software Solution ERP v2

A clean, portable ERP implementation workspace. The production main branch is not modified by this development branch.

## Current architecture
- Web client: React + TypeScript + Vite.
- API: Node.js + TypeScript + Express.
- Database: PostgreSQL.
- Hosting direction: self-hostable with Docker Compose; no mandatory proprietary cloud database.
- Mobile: separate Android/iOS clients are planned after the API and workflows stabilize.

## Local development
Web client: cd erp-v2; npm install; npm run dev.
API: cd erp-v2/api; npm install; npm run dev.
The API health endpoint is GET /api/v1/health. It reports database connectivity; it is not a production authentication endpoint.

## Self-hosted database and API
1. Install Docker Engine and Docker Compose on a supported host.
2. Copy infra/.env.example to infra/.env and set a strong unique POSTGRES_PASSWORD.
3. From erp-v2/infra, run docker compose up -d --build.
4. Verify http://127.0.0.1:4000/api/v1/health from the host.
5. Do not expose PostgreSQL port 5432 publicly. Put the API behind a TLS reverse proxy before remote access.
6. Keep secrets out of Git. Restrict host and backup access.
The ordered SQL files 001–005 are mounted into PostgreSQL's first-initialization directory. They run only when PostgreSQL initializes a new empty data volume. Existing volumes are never migrated automatically. This is a development foundation, not a complete ERP schema or production migration.

## Backup and recovery
Set DATABASE_URL and run infra/backup-postgres.sh with PostgreSQL client tools installed. Configure BACKUP_DIR to a protected local disk or mounted backup volume. RETENTION_DAYS=0 keeps backups indefinitely; a positive number enables age-based cleanup. Indefinite retention does not mean unlimited storage: monitor capacity and copy backups to a separate physical/off-site location. Test restores regularly using pg_restore into a separate database. Back up uploaded documents as well as the database.

## Security status
- Company membership and role/module permission tables are part of the initial schema foundation.
- RLS policies are defense-in-depth scaffolding. The API must set a trusted company context only after authenticating the user and verifying membership.
- Authentication, membership revalidation and module/action permission middleware are implemented for the development identity/User Master scope. Inventory/GRN endpoints now use transaction-scoped company context and company RLS on inventory tables. Production, dispatch, finance CRUD APIs, audit-safe transaction posting, rate limiting, TLS deployment, and independent security tests are NOT complete.
- Do not use this foundation with real production data until these controls are implemented and independently tested.

## Permission model
Company Admin will assign per-company sub-user permissions for each module and action: view, create, edit, approve, export. Both navigation visibility and every API operation must enforce the same server-verified permissions. A hidden menu is not a security boundary.

## Current status
- Initial BI dashboard preview exists; figures are illustrative, not live records.
- PostgreSQL core identity/company/role/module-permission/audit schema foundation added.
- API health service and self-hosted Docker Compose foundation added.
- Configurable PostgreSQL backup script added.
- Inventory/GRN/FIFO API foundations are implemented but require integration tests. Production, sales, dispatch, finance/GST, PDF/Excel and mobile clients remain to be implemented and tested.
- No database has been provisioned and no deployment has been performed.
## Authentication and sub-user access (development stage)

The API now includes:
- First-run company and Company Admin bootstrap at `POST /api/v1/setup/bootstrap`, protected by the private `x-bootstrap-secret` header. It works only while the companies table is empty.
- Sign-in at `POST /api/v1/auth/login` using company code, email and password.
- Current profile at `GET /api/v1/auth/me`.
- Module permissions at `GET /api/v1/access/modules`.
- Company Admin sub-user creation at `POST /api/v1/users` with per-module View, Create, Edit, Approve and Export permissions.
- Company-scoped User Master listing at `GET /api/v1/users`.
- Read and update a sub-user's module permissions at `GET/PUT /api/v1/users/:companyUserId/permissions`.

Passwords are stored as bcrypt hashes. API sessions are signed JWTs with an eight-hour expiry. Protected requests re-check that the user, company membership and company are still active. Sub-users cannot use User Management; permissions are checked server-side.

### Fresh database setup

The Docker Compose stack runs `001_core.sql`, `002_auth_rbac.sql`, `003_membership_rls_adjustment.sql`, `004_inventory.sql`, and `005_material_issue.sql` in filename order only when PostgreSQL initializes a new empty data volume. Copy `infra/.env.example` to `infra/.env`, set strong independent values for `POSTGRES_PASSWORD`, `JWT_SECRET` (at least 32 characters) and `BOOTSTRAP_SECRET`, then start the stack. Send the first-run bootstrap request from a trusted setup client; never put either secret in browser code. After bootstrap, rotate or remove `BOOTSTRAP_SECRET`.

Example bootstrap JSON body:
```json
{
  "companyName": "Your Company",
  "companyCode": "COMP001",
  "fullName": "Company Administrator",
  "email": "admin@example.com",
  "password": "Use-A-Strong-Unique-Password"
}
```

Sub-user creation JSON body:
```json
{
  "fullName": "Store Operator",
  "email": "operator@example.com",
  "password": "Use-A-Strong-Unique-Password",
  "permissions": [
    { "moduleCode": "inventory", "view": true, "create": true },
    { "moduleCode": "purchase", "view": true },
    { "moduleCode": "reports", "view": true, "export": true }
  ]
}
```

The in-app login, Company Admin User Master and Inventory/GRN API are development-stage features. The database migrations have not been executed against a provisioned database, and the API has not yet been deployed or end-to-end tested. CI build checks do not prove database behavior or authorization isolation. Do not reuse the old Appwrite database for this clean v2 setup.

## User Master development update
- Added company-scoped User Master listing for Company Admin.
- Added Company Admin endpoint to replace a sub-user's module/action permissions.
- Authentication now re-reads the user's current role from the database on each protected request; a changed role forces a fresh sign-in rather than trusting an old admin claim.
- Removed the premature `company_users` RLS policy from the fresh schema because current API lookups do not yet establish a request-scoped PostgreSQL setting on every pooled connection. Membership queries are explicitly company-filtered. Operational tables must not be exposed until request-scoped RLS middleware and tests are in place.
- For an already-created development database, apply `003_membership_rls_adjustment.sql` manually after reviewing it.
- Added GitHub Actions build checks for the web and API projects. A green build is not an end-to-end security or workflow test.

## Web sign-in integration (development)
- The web app now opens on an in-app Company Code + email + password login screen.
- Login calls the API and keeps the bearer token in tab-scoped session storage (not persistent local storage).
- On sign-in, the web app loads the authenticated profile and server-issued module list. Navigation is filtered using `can_view` values from the API.
- Configure the public `VITE_API_BASE_URL` at web build time. This value is an API URL only; never put database credentials, JWT secrets or the bootstrap secret in frontend environment variables.
- The dashboard remains explicitly marked as sample/preview data. Inventory and Purchase screens are connected to the development APIs; Production, Dispatch, Daily Tasks and dashboard live reporting remain pending.


## User Master UI status
The authenticated web client includes a Company Admin-only User Master screen. It can create sub-users, list users in the active company, read a sub-user's permissions and replace those permissions. It supports per-module View/Create/Edit/Approve/Export toggles. Company Settings and User Management are excluded from sub-user grants. This is not yet backed by a provisioned database; test it in an isolated development environment before considering deployment.


## Inventory API foundation (development)
Migration `004_inventory.sql` adds company-owned suppliers, material master, GRN headers/lines, FIFO stock lots and stock ledger tables. All six tables have forced row-level security using transaction-local `app.company_id`. API repositories check out one PostgreSQL connection, begin a transaction, set that company context locally, perform the complete operation on the same connection, then commit or roll back.

Authenticated endpoints:
- `GET/POST /api/v1/materials` — list/create company materials (inventory View/Create).
- `GET/POST /api/v1/suppliers` — list/create company suppliers (purchase View/Create).
- `GET/POST /api/v1/grns` — list/post GRNs; posting atomically creates GRN lines, stock lots and inward ledger entries (purchase View/Create).
- `GET /api/v1/stock/fifo?materialId=<uuid>` — available lots ordered oldest-first, with per-material available quantity (inventory View).

The GRN posting endpoint is atomic: a failed line/lot/ledger insert rolls back the entire document. Production, dispatch, task, quality, machine, finance and dashboard foundations are described in the later module sections. Browser-print tag/slip and report export workflows are available; these still require integration validation. Apply migrations only to a fresh isolated development database; existing Docker volumes do not auto-run new SQL files. No database has been provisioned, and no database-level integration or cross-company penetration test has been run.


## Material Issue and FIFO consumption (development)
Migration `005_material_issue.sql` adds company-scoped issue headers and lot-level issue allocations with forced RLS. The Inventory workspace now includes a Material Issue screen.

Authenticated endpoints:
- `GET /api/v1/issues` — list company issues with their material and FIFO lot allocations (inventory View).
- `POST /api/v1/issues` — post a material issue (inventory Create). The API locks available lots in oldest-received order, deducts the requested quantity across lots, writes one issue allocation and stock-ledger outflow per lot, and commits the document as one transaction. If stock is insufficient or any write fails, the entire document rolls back; it never silently posts a partial issue.

The issue UI shows the exact lots consumed. This is code/build-level development only until migrations are applied to a fresh isolated database and concurrency, rollback, permissions and cross-company tests are completed.

## Production Entry and finished-goods lots (development)
Migration `006_production.sql` adds company-scoped production orders, RM-to-FIFO-lot consumption allocations and finished-goods output lots. It extends the stock-lot source model so a lot can originate from either a GRN line or a production output line, never both. The migration is mounted after `005_material_issue.sql` for a newly initialized development database.

Authenticated endpoints:
- `GET /api/v1/production/materials` — production-authorized material catalogue and available stock.
- `GET /api/v1/production` — production history with consumed RM lots and generated FG lots.
- `POST /api/v1/production` — post a production batch. RM consumption is allocated oldest-lot-first under row locks; finished goods are created as new stock lots and stock-ledger inward entries. Insufficient RM stock, invalid RM/FG categories or any write failure rolls back the complete batch.

The Production workspace now provides batch details, multiple RM consumption lines, multiple FG output/lot lines and production history. FG unit cost is currently estimated by allocating total consumed material cost over total FG quantity; labour, machine overhead, scrap/yield variance and weighted multi-product costing are not yet included. This is a development implementation, not a production-validated costing method. Migration execution, database integration, concurrent posting, returns, dispatch linkage, and cross-company authorization tests remain pending.

## Production Return (development)
Migration `007_production_returns.sql` adds return headers and lines. A return is linked to the original production consumption and restores stock to the exact FIFO lot from which the RM was issued. The API locks the original consumption and lot, totals previous posted returns, rejects over-returns and writes a `production_return` stock-ledger inward entry in the same transaction.

Authenticated endpoints:
- `GET /api/v1/production/returns` — list company production returns (production View).
- `POST /api/v1/production/returns` — return unused RM against a production batch (production Create). The return quantity cannot exceed the original consumed quantity less previous returns.
The Production workspace includes the return entry form and return history. Migration 007 is mounted after migration 006 for a newly initialized isolated development database. No live database migration has been run.


## Commercial, operations, quality, tasks and finance (development)
Migrations `008_operations.sql` and `009_finance.sql` add company-scoped customer master, dispatch plans and dispatch headers/lines, POD tracking, daily tasks, quality inspections, machine register/maintenance and a basic finance register. The Docker Compose init mounts them after migrations 001–007 for a NEW development database only.

Authenticated API workflows:
- `GET/POST /api/v1/customers` — customer master (Sales View/Create); `GET /api/v1/sales/summary` — Top 10 customer dispatch invoice values.
- `GET /api/v1/dispatch/materials`, `GET/POST /api/v1/dispatch/plan`, `GET/POST /api/v1/dispatch` — company dispatch planning and posting. Dispatch posting locks finished-good FIFO lots, deducts stock, records lot allocations and stock-ledger outflow atomically.
- `PATCH /api/v1/dispatch/:id/pod` — POD pending/received/rejected status, received date and reference.
- `GET/POST /api/v1/tasks`, `PATCH /api/v1/tasks/:id` — manually create tasks and update pending/in-progress/completed/cancelled status.
- `GET/POST /api/v1/quality` — incoming, in-process and final quality inspection register.
- `GET/POST /api/v1/machines`, `POST /api/v1/machines/:id/maintenance` — machine register and service history.
- `GET/POST /api/v1/finance/entries`, `PATCH /api/v1/finance/entries/:id/settlement` — invoice, receipt, payment, expense and settlement register.
- `GET /api/v1/dashboard/summary` and `GET /api/v1/reports/dashboard` — company-scoped live stock, production, dispatch, POD, task, dispatch-plan, RM consumption and customer sales figures. `GET /api/v1/reports/dispatch` returns dispatch/invoice/POD detail rows.

The web workspace now includes Dispatch & POD, Daily Tasks, Sales/customer master, Quality Control, Machines, Finance & Accounts, Masters catalogue, Company Settings (administrator only) and a data-backed dashboard. GRN tag sheets, Material Issue slips, production FG lot tags and dispatch tags use the browser print dialog; choose “Save as PDF” to save a PDF. Dashboard and Reports also provide print-to-PDF.

Important implementation boundaries:
- All migrations are still unapplied. Existing database volumes do not automatically run new init scripts; only initialize a fresh isolated development database after reviewing the schema.
- No live Appwrite/production database or live site has been changed or deployed.
- The finance register is a basic document/settlement register, not a full double-entry general ledger, GST return, bank reconciliation or statutory accounting package.
- Dispatch supports one FG line per submitted form at present; the API accepts multiple lines. POD is status/reference tracking, not a document upload workflow.
- Quality inspection records do not yet quarantine or release stock automatically.
- Machine maintenance is a register and service log, not IoT/OEE integration.
- Customer sales ranking is based on dispatch invoice values; order-book, credit ageing and margin analytics are not implemented.
- Browser print-to-PDF requires a user print/save action. Automated server-side PDF files and barcode/QR scanning are not implemented.
- Database integration, migration execution, concurrency/rollback, cross-company penetration, role permission, UI end-to-end and restore/backup tests remain pending. Do not treat this branch as production-ready until those checks and deployment setup are completed.


## Restricted database runtime role
The development Compose stack initializes PostgreSQL as the database administrator, creates a separate `ab_erp_app` login, grants only schema/table/sequence runtime privileges, and runs the API using that non-superuser role. The app role is not a table owner, so PostgreSQL `FORCE ROW LEVEL SECURITY` applies to company-owned tables. Copy `infra/.env.example` to `infra/.env` and set distinct strong values for `POSTGRES_PASSWORD`, `APP_DB_PASSWORD`, `JWT_SECRET` (at least 32 characters) and `BOOTSTRAP_SECRET`. Never place these values in Vite client variables or commit the real `.env` file. The one-time init scripts and migrations run only when the PostgreSQL data volume is first initialized.


## Restore drill (development and disaster recovery)

The backup script creates a PostgreSQL custom-format archive and a SHA-256 checksum. A backup is not considered recoverable until it has been restored and validated.

1. Create a NEW, empty recovery database on an isolated PostgreSQL instance. Do not point the restore command at the current production database.
2. Copy the backup archive and its `.sha256` file to the recovery host.
3. Set `RESTORE_DATABASE_URL` to the new empty recovery database and run `infra/restore-postgres.sh /path/to/ab-erp-YYYYMMDDTHHMMSSZ.dump`.
4. The restore script verifies the checksum when present, validates the archive, refuses targets that already contain user tables, and does not drop or overwrite existing objects.
5. Validate company records, users, permissions, stock lots, ledger totals and document counts before considering recovery successful.
6. Back up uploaded documents separately; PostgreSQL dumps do not include files stored outside the database.

Example:

```sh
RESTORE_DATABASE_URL='postgresql://recovery_user:secret@recovery-host:5432/ab_erp_recovery' \
  infra/restore-postgres.sh ./backups/ab-erp-20261220T120000Z.dump
```

Run restore drills only against isolated recovery databases. Keep backup credentials and archives out of Git and the web client. The script has been added to the development branch; an actual restore drill still requires a provisioned test PostgreSQL host and a real backup archive.


## Deployment readiness gate (2026-12-20)

The Compose stack is a self-hosted development deployment baseline, not a production launch approval.

- Fresh-volume initialization includes the restricted API database role and SQL migrations 001–010 in order. Compose initialization scripts run only when the PostgreSQL data directory is empty; never delete a volume to force migrations.
- PostgreSQL and API ports are bound to loopback (127.0.0.1). Remote access requires a separately configured TLS reverse proxy/firewall; do not expose port 5432.
- The API container now has a health check against `/api/v1/health`. A healthy response proves API-to-database connectivity only, not that every module is production-complete.
- CI currently verifies web/API compilation, all SQL migrations on a fresh PostgreSQL instance, shell syntax for backup/restore, and the automated API workflow suite including sub-user module/action permission denials.
- Before real use, provision a separate host and database, configure unique secrets outside Git, enable TLS and firewall rules, run a backup and a restore drill into a separate empty database, test company-to-company isolation, exercise every required workflow in a real browser, verify generated tags/PDF/print output, and document monitoring/incident recovery.
- Production/Dispatch/Finance API coverage, dedicated PDF generation, browser end-to-end coverage, independent security review, and mobile clients must be considered incomplete until separately demonstrated. Do not migrate or connect the legacy Appwrite production database to this V2 schema.

No live service was deployed by this change. Do not treat CI's temporary PostgreSQL container as a persistent database or a recoverable customer-data backup.


## Manufacturing approvals, audit and notifications

High-impact Material Issue (including PPC requisition issue), Production Return, QA Rejection, and Dispatch submissions from non-admin users are held as pending approval requests. The approval inbox enforces separation of duties; a different authorized approver executes the original transaction after approval. Successful API mutations are appended to the company-scoped activity log. The notification center surfaces pending approvals, low-stock materials, overdue PPC plans, and aged pending PODs.
