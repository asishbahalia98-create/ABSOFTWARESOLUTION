# AB ERP schema migration

## What this migration does

`prepare-company-security-columns.js` is an additive migration for the existing Appwrite TablesDB:

- Companies: adds optional Text `team_id` (size 100) if missing.
- Users: adds optional Text `auth_user_id` and `team_id` (size 100) if missing.

It does not delete or update rows, change existing columns, alter permissions, create Teams, or enable RLS. It intentionally leaves the accidentally-added `Companies.auth_user_id` column untouched.

## Before running

1. Export and keep CSV backups of all five existing tables.
2. Use a server-side environment only. Never put the Appwrite API key in frontend HTML, JavaScript, GitHub source, or a message.
3. Create/use an Appwrite API key with only the required TablesDB read and write scopes.
4. Confirm the project, database, and table IDs in the script.

## Dry run

From the `AB-ERP` directory, provide these environment variables in a secure server/terminal environment:

- `APPWRITE_ENDPOINT`
- `APPWRITE_PROJECT_ID`
- `APPWRITE_DATABASE_ID`
- `APPWRITE_API_KEY`

Then run:

```sh
node scripts/prepare-company-security-columns.js
```

The default is dry-run mode. It reports which columns would be added and makes no schema changes.

## Apply

Only after reviewing the dry-run output, run:

```sh
APPLY_SCHEMA=true node scripts/prepare-company-security-columns.js
```

Wait for Appwrite to finish creating the columns. Verify their status is **Available** in the Console.

## Important follow-up

Adding these columns is not the same as completing company security. Do not enable RLS and do not change row permissions yet. Existing user records still need trusted Appwrite Auth ID mapping, and company Teams and row permissions must be designed and tested before any security enforcement rollout.
