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
The initial SQL file is mounted into PostgreSQL's first-initialization directory. It runs only when PostgreSQL initializes a new empty data volume. It is a development foundation, not a complete ERP schema or production migration.

## Backup and recovery
Set DATABASE_URL and run infra/backup-postgres.sh with PostgreSQL client tools installed. Configure BACKUP_DIR to a protected local disk or mounted backup volume. RETENTION_DAYS=0 keeps backups indefinitely; a positive number enables age-based cleanup. Indefinite retention does not mean unlimited storage: monitor capacity and copy backups to a separate physical/off-site location. Test restores regularly using pg_restore into a separate database. Back up uploaded documents as well as the database.

## Security status
- Company membership and role/module permission tables are part of the initial schema foundation.
- RLS policies are defense-in-depth scaffolding. The API must set a trusted company context only after authenticating the user and verifying membership.
- The current API has a health endpoint only. Authentication, authorization middleware, CRUD APIs, audit-safe transaction posting, rate limiting, TLS deployment, and security tests are NOT complete.
- Do not use this foundation with real production data until these controls are implemented and independently tested.

## Permission model
Company Admin will assign per-company sub-user permissions for each module and action: view, create, edit, approve, export. Both navigation visibility and every API operation must enforce the same server-verified permissions. A hidden menu is not a security boundary.

## Current status
- Initial BI dashboard preview exists; figures are illustrative, not live records.
- PostgreSQL core identity/company/role/module-permission/audit schema foundation added.
- API health service and self-hosted Docker Compose foundation added.
- Configurable PostgreSQL backup script added.
- Inventory, FIFO, purchasing, production, sales, dispatch, finance/GST, full authentication, PDF/Excel and mobile clients remain to be implemented and tested.
- No database has been provisioned and no deployment has been performed.