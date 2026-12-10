# AB ERP Appwrite Function

This is a first-stage connection verifier, not the finished ERP API. It checks that:
- the caller has a valid signed-in Appwrite user session;
- the server-side API key can read the configured Appwrite database.

## Appwrite Function settings

- Runtime: Node.js 26
- Entrypoint: `src/main.js`
- Execute role: Any is acceptable ONLY because the function rejects requests without a valid Appwrite user JWT. Do not add guest access to the database tables.
- Environment variables (Function > Settings > Variables):
  - `APPWRITE_ENDPOINT` = `https://sgp.cloud.appwrite.io/v1`
  - `APPWRITE_PROJECT_ID` = your project ID
  - `APPWRITE_DATABASE_ID` = your database ID
  - `APPWRITE_API_KEY` = your newly-created API key (keep secret; never put it in frontend or GitHub)

## Deploy

Deploy this folder as the function source. Do not deploy the Appwrite starter template unchanged.

## Test

Call the function from a signed-in browser session and pass the current Appwrite user JWT in the `X-Appwrite-User-JWT` header. A successful response contains `ok: true`, the signed-in user's ID/email, and the database name.

This function intentionally does not create, update, delete, or expose business rows. The next stage must implement user-to-company mapping and company-level authorization before enabling ERP transactions.
