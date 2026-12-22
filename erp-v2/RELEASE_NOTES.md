# ERP V2 release notes — 2026-12-23

## Consolidated Sales and QA release

- Added customer quotation creation and register with GST-inclusive line totals.
- Added quotation status lifecycle: draft, sent, accepted, rejected, expired, cancelled, converted.
- Added quotation-to-Sales-Order conversion with source quotation and customer PO reference.
- Added direct Sales Order creation and register.
- Added company/year-scoped database-generated QUO and SO numbering.
- Made quotation conversion idempotent to prevent duplicate Sales Orders.
- Locked Production Return machine selection to the machine on its selected Issue Slip.
- Added company-scoped RLS for quotation and Sales Order records and a Sales Order reference on invoices.

## Verification

- Clean PostgreSQL migration chain through migration 033 passed.
- API and frontend builds passed.
- Mobile/desktop browser smoke tests passed.
- Existing ERP PostgreSQL integration suite passed.
- Dedicated Sales quotation / Sales Order integration tests passed.
- Backup and restore validation passed.

GST IRP / E-Way Bill live provider integration remains dependent on approved third-party credentials.

## Deployment sync check

- Release content is unchanged; this commit is a harmless in-scope repository update used to verify the Render Git auto-deploy event delivery.
