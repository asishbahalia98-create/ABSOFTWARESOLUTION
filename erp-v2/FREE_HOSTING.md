# AB Software Solution ERP V2 — free preview hosting

This guide creates a **test/preview deployment**, not a production-grade ERP. It does not touch the legacy Appwrite deployment or its database.

## Free services used

- **Cloudflare Pages** for the React web client.
- **Render Free Web Service** for the Node API.
- **Neon Free PostgreSQL** for the database.

Important limits: Render Free services sleep after 15 minutes idle and can take about a minute to wake. Neon Free compute suspends after 5 minutes idle and has free-tier quotas. Free hosting has no production uptime guarantee. Keep independent backups and do not store critical live business records until a paid/managed production setup and restore drill are in place.

## 1. Create the database (Neon)

1. Sign in to Neon and create a new PostgreSQL project named `ab-erp-v2-preview`.
2. Copy the connection string; keep it private.
3. In the Neon SQL Editor, run migrations in order: `001_core.sql`, `002_auth_rbac.sql`, `003_membership_rls_adjustment.sql`, `004_inventory.sql`, `005_material_issue.sql`, `006_production.sql`, `007_production_returns.sql`, `008_operations.sql`, `009_finance.sql`, and `010_app_role_grants.sql`.
4. The local Docker bootstrap script `000_create_app_role.sh` is not a SQL Editor script. Create a restricted runtime login in Neon using a separate strong password, grant it CONNECT and USAGE on schema public, and grant the required table/sequence privileges after applying the migrations. Use that restricted login in the API connection string; never use the Neon owner credential for the running API.
5. Review the RLS policies and runtime grants before exposing the API. Do not bypass RLS or make tables public.

## 2. Deploy the API (Render)

1. Sign in to Render and choose **New → Blueprint**.
2. Connect this GitHub repository and select branch `erp-v2-development`.
3. Render will read the root `render.yaml` and create the API service.
4. In the service environment, set:
   - `DATABASE_URL`: Neon connection string for the restricted runtime user, with SSL required.
   - `WEB_ORIGIN`: the exact Cloudflare Pages URL after step 3.
   - `JWT_SECRET`: a unique random secret of at least 32 characters.
   - `BOOTSTRAP_SECRET`: a different unique random one-time secret.
5. Deploy and wait for the service health check `/api/v1/health` to pass. Copy the Render service URL.

## 3. Deploy the web client (Cloudflare Pages)

1. Sign in to Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git.
2. Select this repository and branch `erp-v2-development`.
3. Set root directory to `erp-v2`, build command to `npm install && npm run build`, and output directory to `dist`.
4. Add build environment variable `VITE_API_BASE_URL` with the Render API origin (for example `https://your-api.onrender.com`, without a trailing slash).
5. Deploy and copy the Pages URL.
6. Return to Render and set `WEB_ORIGIN` to the exact Pages URL, then redeploy the API.

## 4. Initialize the first Company Admin

The bootstrap secret must never be placed in frontend code or shared publicly. Use a trusted terminal or API client to send one POST request to:

`POST https://YOUR-API-URL/api/v1/setup/bootstrap`

Header: `x-bootstrap-secret: YOUR_BOOTSTRAP_SECRET`

JSON body:
```json
{
  "companyName": "AB Software Solution",
  "companyCode": "AB001",
  "fullName": "Company Administrator",
  "email": "YOUR_ADMIN_EMAIL",
  "password": "CHOOSE_A_UNIQUE_PASSWORD_AT_LEAST_10_CHARACTERS"
}
```

Save the returned company code, admin email and password securely. After successful bootstrap, rotate or remove `BOOTSTRAP_SECRET` from Render. The bootstrap endpoint rejects a second initialization once a company exists.

## 5. Mandatory verification before business use

- Confirm API health and database connectivity.
- Sign in and create a test sub-user with restricted module permissions.
- Verify another company cannot read the first company's records.
- Test GRN → FIFO stock → material issue → production → FG stock → dispatch → POD.
- Test production return, daily tasks, dashboard and all report exports.
- Test backup and restore into a separate empty database.
- Verify browser print/save-PDF output and mobile layout.

The current branch has green CI build/migration/integration checks, but it has **not** been deployed or browser-tested against this hosted stack. Production/Dispatch/Finance, cross-company isolation and backup/restore still require independent live verification. Do not connect the old Appwrite database to this V2 database.
