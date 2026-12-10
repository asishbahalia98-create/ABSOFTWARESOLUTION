# AB Software Solution ERP — Appwrite Security Setup

This document is the security implementation plan for the existing Appwrite project. It is deliberately non-destructive: it does not change existing rows, enable RLS, or grant broad access.

## Project configuration

- Endpoint: https://sgp.cloud.appwrite.io/v1
- Project: 6b16b90a000b6557b520
- Database: 6b1abcba0029302fd78f

## Existing tables (keep IDs; do not recreate)

| Table | Table ID |
|---|---|
| Companies | 6b1abd0c00111379fe76 |
| Users | 6b1ac452000da3cb04fd |
| Material Master | 6b1ac5ae000ded8cd3f7 |
| GRN Inward | 6b1ac71400259438b2ff |
| Material Issue | 6b1ac8c1003920dab4ce |

All five tables were reported by the owner as having Row-Level Security OFF. No permission changes have been made by this deployment.

## Required identity mapping before enabling row security

The Users table currently has company_id, user_name, email, role, status, permissions and created_at. It does not yet have a confirmed Appwrite Auth user ID or a verified Appwrite Team ID. Add these columns before rollout:

- auth_user_id — string, required for active users, unique index
- team_id — string, required for active company users
- role — keep existing field; allowed values: master_admin, company_admin, sub_user, viewer
- permissions — keep existing field; store a JSON string or move to a dedicated permissions table

Do not use email alone as the authorization identity. Map the authenticated Appwrite user $id to auth_user_id.

## Company isolation model

1. Create one Appwrite Team per company. Store its Team ID on the matching Companies row (add team_id string).
2. Add each company's authenticated users to only that company's Team.
3. Master Admin is assigned a separate trusted admin role/group and is never inferred from a user-editable Users row alone.
4. For each company-owned row in Material Master, GRN Inward and Material Issue, set row permissions to that company's Team:
   - read: team:<company-team-id>
   - update: team:<company-team-id>
   - delete: team:<company-team-id> only for authorized roles
   - create: authenticated company users only after server-side company membership validation
5. Enable Row-Level Security on each company-owned table only after every existing row has valid company permissions.
6. Companies rows and Users rows must also receive restrictive row permissions. Never grant broad any/guests access to these tables.
7. A company_id filter in the browser is only a convenience filter, not a security boundary.

## Role policy

| Role | Company scope | Capabilities |
|---|---|---|
| master_admin | All companies | Manage companies, users, configuration and all records |
| company_admin | Own company | Manage own users and company records |
| sub_user | Own company | Only explicitly assigned module/actions |
| viewer | Own company | Read-only access to permitted modules |

The frontend must hide unavailable actions for usability, but Appwrite row permissions and trusted server-side checks must enforce access. Never trust a role or company_id sent by the browser without checking the authenticated user mapping.

## Safe rollout sequence

1. Back up/export all five tables.
2. Add Companies.team_id and Users.auth_user_id, Users.team_id.
3. Create Teams and map existing companies/users.
4. Backfill restrictive row permissions on every existing row, preserving data.
5. Verify with two test companies and separate test accounts:
   - Company A cannot list/read/update/delete Company B rows.
   - Company B cannot list/read/update/delete Company A rows.
   - Viewer cannot write.
   - Sub-user cannot use unassigned modules.
   - Master Admin can access all companies.
6. Only then enable RLS table by table, starting with a test table or staging copy.
7. Re-test reads, writes, updates, deletes and multi-item GRN/Issue workflows.

## Important Appwrite Console note

RLS OFF is not itself a complete permission policy. Enabling RLS before row permissions are populated can make existing records inaccessible. Do not switch RLS ON yet. Do not add `any` or `guests` permissions. Do not expose an Appwrite API key in the browser.

## Current implementation status

- Existing table IDs and project configuration documented.
- Security architecture and migration order documented.
- No live Appwrite permissions or RLS settings have been changed.
- The current ERP HTML is still an initial sign-in/dashboard preview; transaction modules and enforced company authorization are not complete.
