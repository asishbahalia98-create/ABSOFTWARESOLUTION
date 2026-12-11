/**
 * Safe, additive Appwrite schema migration for AB ERP.
 *
 * Default mode is DRY RUN. To apply:
 *   APPWRITE_ENDPOINT=https://sgp.cloud.appwrite.io/v1
 *   APPWRITE_PROJECT_ID=...
 *   APPWRITE_DATABASE_ID=...
 *   APPWRITE_API_KEY=... (server-side key with TablesDB read/write scopes)
 *   APPLY_SCHEMA=true node scripts/prepare-company-security-columns.js
 *
 * This script only adds missing optional varchar columns. It never edits or
 * deletes rows, existing columns, permissions, indexes, or RLS settings.
 * Keep the accidentally-created Companies.auth_user_id column untouched.
 */

const endpoint = (process.env.APPWRITE_ENDPOINT || "").replace(/\/$/, "");
const projectId = process.env.APPWRITE_PROJECT_ID || "";
const databaseId = process.env.APPWRITE_DATABASE_ID || "";
const apiKey = process.env.APPWRITE_API_KEY || "";
const apply = process.env.APPLY_SCHEMA === "true";

const tables = [
  {
    id: "6b1abd0c00111379fe76",
    name: "Companies",
    columns: [{ key: "team_id", size: 100 }]
  },
  {
    id: "6b1ac452000da3cb04fd",
    name: "Users",
    columns: [
      { key: "auth_user_id", size: 100 },
      { key: "team_id", size: 100 }
    ]
  }
];

if (!endpoint || !projectId || !databaseId || !apiKey) {
  console.error("Missing APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_DATABASE_ID, or APPWRITE_API_KEY.");
  process.exit(1);
}

const headers = {
  "X-Appwrite-Project": projectId,
  "X-Appwrite-Key": apiKey,
  "Content-Type": "application/json"
};

async function request(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { ...headers, ...(options.headers || {}) } });
  const body = await response.text();
  let data = {};
  try { data = body ? JSON.parse(body) : {}; } catch (_) { data = { raw: body }; }
  if (!response.ok) {
    throw new Error(`${options.method || "GET"} ${url} failed (${response.status}): ${body}`);
  }
  return data;
}

async function main() {
  const dbUrl = `${endpoint}/tablesdb/${encodeURIComponent(databaseId)}`;
  await request(dbUrl);

  for (const table of tables) {
    const tableUrl = `${dbUrl}/tables/${encodeURIComponent(table.id)}`;
    const actualTable = await request(tableUrl);
    console.log(`Verified table: ${actualTable.name || table.name} (${table.id})`);

    const columnsUrl = `${tableUrl}/columns`;
    const result = await request(columnsUrl);
    const existing = new Set((result.columns || []).map(column => column.key));
    for (const column of table.columns) {
      if (existing.has(column.key)) {
        console.log(`Already exists: ${table.name}.${column.key} — no change`);
        continue;
      }

      const payload = {
        key: column.key,
        size: column.size,
        required: false,
        default: null,
        array: false
      };
      if (!apply) {
        console.log(`DRY RUN: would add optional Varchar column ${table.name}.${column.key} (size ${column.size})`);
        continue;
      }

      await request(`${columnsUrl}/varchar`, {
        method: "POST",
        body: JSON.stringify(payload)
      });
      console.log(`Requested creation: ${table.name}.${column.key}`);
    }
  }

  if (!apply) {
    console.log("DRY RUN complete. No schema changes were made. Set APPLY_SCHEMA=true only after reviewing this plan.");
  } else {
    console.log("Schema migration requests completed. Check Appwrite Columns and wait for each column status to become Available.");
    console.log("No row data, permissions, indexes, or RLS settings were changed.");
  }
}

main().catch(error => {
  console.error(error.message || error);
  process.exit(1);
});
