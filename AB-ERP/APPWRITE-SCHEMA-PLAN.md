# AB ERP — Appwrite schema plan for remaining modules

This is a provisioning contract for the next ERP release. It does not create tables or change the live Appwrite database. Existing five table IDs must be retained.

## Existing tables

Keep the current Companies, Users, Material Master, GRN Inward and Material Issue tables. Before enabling writes, add and backfill trusted identity/team mappings as described in SECURITY-SETUP.md.

### Material Master stock limits

Keep the existing Material Master table ID. Its stock-control fields are company-defined numeric values:

| Column | Type | Required | Purpose |
|---|---|---:|---|
| minimum_stock | double | no | User-defined lower stock threshold |
| maximum_stock | double | no | User-defined upper stock threshold |
| reorder_level | double | no | User-defined replenishment trigger |

The dashboard must read these values from each material row; it must not apply hard-coded limits. Status precedence: **Red** when available stock is below `minimum_stock`; **Yellow** when stock is at/above minimum and at/below `reorder_level`; **Green** when stock is above reorder and at/below maximum. Stock above `maximum_stock` must be shown as an over-maximum exception, not silently classified as normal. If a threshold is unset, show that material as **Not configured** rather than guessing. Do not backfill invented values.

## New tables to provision

All company-owned tables require a required `company_id` string column. Use required `created_at` datetime and `created_by` string columns where shown. Use Appwrite row permissions restricted to the owning company Team; do not grant `any` or `guests`.

### Production Orders

| Column | Type | Required | Purpose |
|---|---|---:|---|
| company_id | string | yes | Company boundary |
| production_no | string | yes | Company-unique production number |
| production_date | datetime | yes | Production date |
| machine_number | string | no | Machine/work centre |
| department | string | no | Department |
| material_code | string | yes | Finished-good code |
| material_name | string | yes | Finished-good name |
| planned_qty | double | yes | Planned output |
| produced_qty | double | no | Confirmed output |
| unit | string | yes | Output unit |
| status | string | yes | draft, released, completed, cancelled |
| created_at | datetime | yes | Audit timestamp |
| created_by | string | yes | Auth user ID |

### Production Consumption

One row per material/lot consumed by a production order. This supports multi-material orders without packing arrays into a single row.

| Column | Type | Required | Purpose |
|---|---|---:|---|
| company_id | string | yes | Company boundary |
| production_no | string | yes | Parent order reference |
| material_code | string | yes | Consumed material |
| material_name | string | yes | Display name |
| lot_number | string | yes | Source lot |
| grn_number | string | no | Original inward reference |
| quantity | double | yes | Consumed quantity |
| unit | string | yes | Quantity unit |
| created_at | datetime | yes | Audit timestamp |
| created_by | string | yes | Auth user ID |

### Production Returns

One row per returned material/lot. Returns must reference the original issue or consumption row and must never silently overwrite stock.

| Column | Type | Required | Purpose |
|---|---|---:|---|
| company_id | string | yes | Company boundary |
| return_no | string | yes | Company-unique return number |
| return_date | datetime | yes | Return date |
| production_no | string | yes | Production reference |
| material_code | string | yes | Returned material |
| material_name | string | yes | Display name |
| lot_number | string | yes | Original lot |
| quantity | double | yes | Returned quantity |
| unit | string | yes | Quantity unit |
| reason | string | no | Return reason |
| created_at | datetime | yes | Audit timestamp |
| created_by | string | yes | Auth user ID |

### Dispatch

One row per dispatch line. A multi-item dispatch uses multiple rows sharing the same dispatch number.

| Column | Type | Required | Purpose |
|---|---|---:|---|
| company_id | string | yes | Company boundary |
| dispatch_no | string | yes | Company-unique dispatch number |
| dispatch_date | datetime | yes | Dispatch date |
| customer_name | string | yes | Customer |
| material_code | string | yes | Finished-good code |
| material_name | string | yes | Finished-good name |
| lot_number | string | yes | Finished-good lot |
| planned_qty | double | no | Planned quantity |
| dispatched_qty | double | yes | Actual quantity |
| unit | string | yes | Quantity unit |
| vehicle_number | string | no | Vehicle reference |
| transporter | string | no | Transporter |
| pod_status | string | yes | pending, received, exception |
| pod_reference | string | no | POD file/reference |
| created_at | datetime | yes | Audit timestamp |
| created_by | string | yes | Auth user ID |

### Stock Ledger

Append-only stock movement history. Do not edit or delete posted ledger rows; corrections must be new reversal/adjustment entries.

| Column | Type | Required | Purpose |
|---|---|---:|---|
| company_id | string | yes | Company boundary |
| transaction_key | string | yes | Idempotency key; unique index |
| transaction_type | string | yes | GRN, ISSUE, PRODUCTION_IN, RETURN, DISPATCH, ADJUSTMENT, REVERSAL |
| reference_no | string | yes | Source document number |
| material_code | string | yes | Item code |
| material_name | string | yes | Item name |
| lot_number | string | no | Lot identity |
| quantity_in | double | yes | Incoming quantity; zero if none |
| quantity_out | double | yes | Outgoing quantity; zero if none |
| unit | string | yes | Unit |
| transaction_at | datetime | yes | Effective timestamp |
| created_at | datetime | yes | Audit timestamp |
| created_by | string | yes | Auth user ID |

### Audit Logs

Append-only record of every successful create/update/delete/post/reverse operation. Never expose this table to ordinary write access.

| Column | Type | Required | Purpose |
|---|---|---:|---|
| company_id | string | yes | Company boundary |
| actor_user_id | string | yes | Auth user ID |
| action | string | yes | Operation name |
| module | string | yes | Module key |
| record_id | string | yes | Affected record |
| reference_no | string | no | Business reference |
| before_json | string | no | Previous values |
| after_json | string | no | New values |
| created_at | datetime | yes | Audit timestamp |

## Required indexes

Create indexes only after checking the exact Appwrite column keys and types:

- Users: unique `auth_user_id`; lookup `email` during migration only; lookup `company_id`.
- Companies: unique `company_code`; unique `team_id` after teams are assigned.
- Material Master: unique composite `company_id + material_code`.
- GRN Inward and Material Issue: `company_id + material_code`, `company_id + lot_number`, `company_id + grn_number` / `issue_number`.
- Production Orders: unique composite `company_id + production_no`.
- Production Consumption: `company_id + production_no`, `company_id + lot_number`.
- Production Returns: unique composite `company_id + return_no`, `company_id + production_no`.
- Dispatch: `company_id + dispatch_no`, `company_id + dispatch_date`, `company_id + customer_name`.
- Stock Ledger: unique `transaction_key`, `company_id + material_code + lot_number`, `company_id + transaction_at`, `company_id + reference_no`.
- Audit Logs: `company_id + created_at`, `company_id + record_id`.

If Appwrite's selected index type does not support a composite/unique definition as written, use the closest supported index and enforce uniqueness in the server with a conflict-safe transaction/idempotency check. Do not treat a non-unique index as a uniqueness guarantee.

## Posting rules the backend must enforce

1. Every request authenticates the Appwrite JWT and maps its `$id` to exactly one active ERP user. Email-only identity mapping is migration-only and must not be the final security boundary.
2. Company ID, actor ID, role and row permissions are derived server-side. Ignore these values if supplied by the browser.
3. Validate positive quantities, allowed units, existing item codes, valid source lots, document status and available stock before posting.
4. A posted document and its ledger movements must be all-or-nothing. If the Appwrite API cannot provide a multi-row transaction, use a server-side posting state/idempotency design with compensating reversals and never report success before every movement is confirmed.
5. Use `transaction_key` to prevent duplicate posting after retries.
6. Do not delete posted documents or ledger rows. Use reversal documents with a reason and audit entry.
7. GRN adds stock; Material Issue and Dispatch consume stock; Production Consumption consumes raw material; Production output adds finished goods; Production Return adds back only validated returned quantity.
8. Keep units separate. Never aggregate quantities with different units.
9. Do not enable write controls until schema, row permissions, company isolation and rollback/retry tests pass.

## Provisioning order

1. Export and back up all existing tables.
2. Add and populate trusted user/team identity mappings.
3. Create the new tables and indexes above.
4. Populate restrictive row permissions on every existing row before enabling RLS.
5. Test two separate companies and test accounts, including cross-company read/write denial.
6. Test duplicate requests, interrupted postings, reversals, lot-level balances, and unit separation in a staging/test company.
7. Only after the tests pass, deploy the backend and enable the relevant UI actions.

**Current status:** this document is a schema and implementation contract only. The new tables, indexes, permissions, ledger posting engine and Appwrite deployment have not been created or verified in the live project.
