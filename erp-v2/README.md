# AB Software Solution ERP v2

New clean ERP application workspace. This branch is isolated from the currently published `main` branch.

## Stack
- React + TypeScript + Vite
- PostgreSQL target database (not provisioned)
- Node.js + TypeScript API (not yet connected)
- Flutter Android/iOS clients planned as a separate application

## Development
```bash
npm install
npm run dev
npm run build
```

## Current status
- Frontend foundation initialized.
- Dashboard and module navigation are the first UI slice.
- Demo values, if shown, are illustrative only and are not live ERP records.
- Authentication, company isolation, PostgreSQL schema, API services, transaction workflows, PDF/Excel exports, and mobile clients remain to be implemented and tested.
- No database has been created and no production deployment has been performed.

## Permission model
Company Admin assigns module access and action permissions (view, create, edit, approve, export) to each company sub-user. Permissions must be enforced by the API, not only by hiding navigation items.