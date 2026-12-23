# AB Software Solution ERP V2

**Current release:** 23 December 2026  
**Live web app:** https://ab-software-solution-erp-v2-web.onrender.com  
**API service:** https://ab-software-solution-erp-v2-api-bsuj.onrender.com  
**Source branch:** `erp-v2-development`

AB Software Solution ERP V2 is a company-scoped manufacturing and operations ERP built with React, TypeScript, Node.js, Express and PostgreSQL. The current hosted environment runs on Render with Neon PostgreSQL. This V2 environment is separate from the legacy Appwrite project.

## Modules and workflows

- **Dashboard / Management Control Room:** live stock, production, dispatch, customer sales, plan-vs-actual and management alerts. Dashboard data refreshes automatically and alert cards link to their source workspaces.
- **Masters and access:** company, customer, supplier, material, finished-good, machine, warehouse and company-user records; company-scoped sub-users with module/action permissions.
- **Purchasing and stores:** purchase orders, partial receipts, GRN inward, incoming QA, supplier invoice references, lot-wise FIFO stock, material issue slips, opening stock and stock adjustments.
- **PPC and production:** BOMs, production plans and revisions, material requisitions, production entry, RM consumption, FG lot creation, QA quantities and production returns.
- **Output warehouses:** WIP, FG, ASSY and REWORK output categories with warehouse/location handling.
- **Machine operations:** machine register, maintenance history, downtime start/close and machine status tracking.
- **Quality:** incoming/in-process/final inspection, accepted/rejected/hold/rework/scrap dispositions, rework release and scrap-disposal approval.
- **Dispatch:** dispatch plan vs actual, finished-goods lot deduction, invoice references and POD pending/received/rejected follow-up.
- **Sales and finance:** customer quotations, quotation-to-sales-order conversion, sales orders, GST invoice calculations and a basic finance/settlement register.
- **Approvals, audit and tasks:** approval inbox for controlled transactions, activity history, notifications and manually created daily tasks.
- **Reports and printouts:** dashboard/dispatch reports and browser print-to-PDF for supported reports, tags and slips. The browser print dialog requires the user to choose Save as PDF.

## Deployment and verification

The current release commit is `db10b6c02d23a9df81ef6346710ee5cfdb7f6248`.

- Render API deploy `dep-dclt5hbncjis73bgmu20`: **live**.
- Render Web deploy `dep-dclt5hbncjis73bgmtvg`: **live**.
- GitHub Actions for the current commit: web/API build checks, fresh PostgreSQL migration + backup/restore + integration checks, and API build all completed successfully.
- The integration suite exercises core purchasing, GRN QA, FIFO, production, returns, machine downtime, QA dispositions, approvals, dispatch/POD, reports, dashboard data, user permissions, and tenant scoping. The sales pipeline suite checks quotation creation and idempotent conversion to sales orders.
- Browser smoke coverage checks the login screen at desktop, Android-sized and iPhone-sized viewports, responsive overflow, PWA assets and language switching. It is not a full authenticated end-to-end test of every screen and dialog.
- A read-only live database integrity audit found no negative stock lots, no negative ledger quantities, no lots whose remaining balance disagreed with their ledger balance, no dispatched headers without lines, and no active production orders without outputs.
- The Render API's active Neon connection was observed using the restricted `ab_erp_app` role (`BYPASSRLS=false`), not the privileged `neondb_owner` role. Tenant-owned operational tables have forced row-level security. `company_users` and `roles` are the deliberate exceptions and are accessed with explicit company-scoped API queries.
- POD attachment and MIS PDF archive endpoints are covered by integration tests for upload, company-scoped listing and download.

These checks are evidence of the tested workflows and deployed services; they are not a guarantee that every real-world client workflow has been manually accepted.

## Important operational boundaries

1. **Administrator sign-in:** the live administrator membership is active, and the production database recorded a successful administrator sign-in at 2026-12-23 14:15:26 UTC (19:45:26 IST). A separate interactive browser acceptance pass across every screen and popup is still required.
2. **Real-user acceptance:** every screen, popup, permission combination, tag printout and report layout should be reviewed by the administrator and representative sub-users before onboarding an external client.
3. **External statutory integrations:** live GST IRP/e-invoice and E-Way Bill provider calls require approved provider credentials. These integrations are excluded from this release.
4. **Finance scope:** the finance register is an operational document/settlement register, not a complete double-entry general ledger, bank reconciliation or statutory accounting package.
5. **POD files and PDF archive:** Dispatch records support company-scoped PDF/JPG/PNG evidence uploads (maximum 4 MB per file, up to 10 files per dispatch). Generated MIS PDFs are saved in a company-scoped report archive. Files are stored in PostgreSQL and included in database backups; monitor database size as the archive grows.
6. **Scheduled email delivery:** in-app notifications and management alerts are available, but scheduled email delivery is not enabled because no SMTP/email-provider credentials are configured on the API service. Add an approved email provider and secrets before enabling automated mail.
7. **Mobile:** the web client is responsive and PWA-capable. Separate native Android/iOS applications are not part of this release.
8. **PDF output:** reports, tags and slips are generated in the browser. Generated MIS PDFs are archived on the server after the user requests the report; automatic scheduled report generation and email delivery are not enabled.
9. **Production operations:** machine downtime and maintenance are user-entered records; no machine PLC/IoT telemetry or automated OEE collection is connected.
10. **Security assurance:** automated company-scope and permission checks are included, but an independent penetration test and a broader multi-company security review remain advisable before onboarding external client companies.
11. **Backups:** backup/restore scripts and CI restore validation exist. The daily GitHub Actions backup workflow is configured for 02:15 UTC, but its latest scheduled run failed because the repository secrets `ERP_DATABASE_URL` and `ERP_BACKUP_ENCRYPTION_KEY` are not configured. Production off-site backup is therefore NOT yet verified. Neon point-in-time history is currently 6 hours on the Free plan. Configure those two secrets (or approve a paid managed backup plan), then run and verify a backup and restore drill.

## Data safety

The live business database was not cleared as part of the recent dashboard fixes. Test records created for verification use the `ZZTEST-` prefix. Do not delete or reset live records or database volumes as a troubleshooting shortcut. Take and verify a backup before any future destructive cleanup or schema operation.

## Local development

Web:
```sh
cd erp-v2
npm ci
npm run dev
```

API:
```sh
cd erp-v2/api
npm ci
npm run dev
```

The API health endpoint is `GET /api/v1/health`; it reports API-to-database connectivity only. Configure `VITE_API_BASE_URL` for the web build and keep `DATABASE_URL`, `JWT_SECRET` and `BOOTSTRAP_SECRET` only in the API environment. Never put database credentials or server secrets in browser code or Git.

For self-hosting, review `infra/`, the ordered SQL migrations in `database/`, and the backup/restore instructions before provisioning a separate environment. Never point a new installation at the legacy Appwrite database or force migrations by deleting an existing database volume.
