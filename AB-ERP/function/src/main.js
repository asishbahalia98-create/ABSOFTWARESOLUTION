const ALLOWED_ORIGIN = "https://asishbahalia98-create.github.io";

module.exports = async ({ req, res, log, error }) => {
  const origin = req.headers.origin || "";
  const cors = {
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Appwrite-User-JWT",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Vary": "Origin"
  };

  if (origin && origin !== ALLOWED_ORIGIN) {
    return res.json({ ok: false, message: "Origin not allowed" }, 403, cors);
  }
  if (req.method === "OPTIONS") return res.text("", 204, cors);

  try {
    const endpoint = process.env.APPWRITE_ENDPOINT;
    const projectId = process.env.APPWRITE_PROJECT_ID;
    const databaseId = process.env.APPWRITE_DATABASE_ID;
    const apiKey = process.env.APPWRITE_API_KEY;
    const userJwtHeader = Object.entries(req.headers || {}).find(([name]) => name.toLowerCase() === "x-appwrite-user-jwt");
    const authorizationHeader = Object.entries(req.headers || {}).find(([name]) => name.toLowerCase() === "authorization");
    const authorizationValue = authorizationHeader ? String(authorizationHeader[1] || "") : "";
    const bearerJwt = authorizationValue.match(/^Bearer\s+(.+)$/i);
    const userJwt = (userJwtHeader && userJwtHeader[1]) || (bearerJwt && bearerJwt[1]) || req.headers["X-Appwrite-User-JWT"] || req.headers["x-appwrite-user-jwt"];

    if (!endpoint || !projectId || !databaseId || !apiKey) {
      return res.json({ ok: false, message: "Function environment variables are incomplete." }, 500, cors);
    }
    if (!userJwt) {
      return res.json({ ok: false, message: "Please sign in first. A valid Appwrite user session is required." }, 401, cors);
    }

    const base = endpoint.replace(/\/$/, "");
    const userResponse = await fetch(base + "/account", {
      headers: {
        "X-Appwrite-Project": projectId,
        "X-Appwrite-JWT": userJwt
      }
    });
    if (!userResponse.ok) {
      return res.json({ ok: false, message: "Your session is invalid or expired. Please sign in again." }, 401, cors);
    }
    const user = await userResponse.json();

    const dbResponse = await fetch(base + "/tablesdb/" + encodeURIComponent(databaseId), {
      headers: {
        "X-Appwrite-Project": projectId,
        "X-Appwrite-Key": apiKey
      }
    });
    if (!dbResponse.ok) {
      const detail = await dbResponse.text();
      error("Appwrite database check failed: " + detail);
      return res.json({ ok: false, message: "User verified, but backend cannot access the configured database. Check API key scopes and database ID." }, 502, cors);
    }
    const database = await dbResponse.json();

    // Read-only verification of the five existing ERP tables.
    // This does not create, update, or delete any database records or schema.
    const expectedTables = [
      { id: "6b1abd0c00111379fe76", name: "Companies" },
      { id: "6b1ac452000da3cb04fd", name: "Users" },
      { id: "6b1ac5ae000ded8cd3f7", name: "Material Master" },
      { id: "6b1ac71400259438b2ff", name: "GRN Inward" },
      { id: "6b1ac8c1003920dab4ce", name: "Material Issue" }
    ];

    const tableChecks = await Promise.all(expectedTables.map(async (table) => {
      const response = await fetch(
        base + "/tablesdb/" + encodeURIComponent(databaseId) +
        "/tables/" + encodeURIComponent(table.id),
        {
          headers: {
            "X-Appwrite-Project": projectId,
            "X-Appwrite-Key": apiKey
          }
        }
      );
      if (!response.ok) {
        const detail = await response.text();
        error("Appwrite table check failed for " + table.name + ": " + detail);
        return { id: table.id, expectedName: table.name, connected: false };
      }
      const actual = await response.json();
      // Read the real column schema so the frontend never guesses table fields.
      const columnsResponse = await fetch(
        base + "/tablesdb/" + encodeURIComponent(databaseId) +
        "/tables/" + encodeURIComponent(table.id) + "/columns",
        {
          headers: {
            "X-Appwrite-Project": projectId,
            "X-Appwrite-Key": apiKey
          }
        }
      );
      let columns = [];
      let schemaVerified = false;
      if (columnsResponse.ok) {
        const columnPayload = await columnsResponse.json();
        columns = Array.isArray(columnPayload.columns)
          ? columnPayload.columns.map(({ key, type, required, size, array }) => ({
              key, type, required: !!required, size: size || null, array: !!array
            }))
          : [];
        schemaVerified = true;
      } else {
        error("Appwrite column schema check failed for " + table.name + ": " + await columnsResponse.text());
      }
      return {
        id: actual.$id,
        name: actual.name || table.name,
        connected: true,
        schemaVerified,
        columns
      };
    }));

    const allTablesConnected = tableChecks.every((table) => table.connected);

    // Log only non-sensitive table IDs/names and connection booleans.
    // Never log API keys, JWTs, passwords, or user records.
    log("ERP_SCHEMA_CHECK " + JSON.stringify({
      allTablesConnected,
      allSchemasVerified: tableChecks.every((table) => table.connected && table.schemaVerified),
      tables: tableChecks.map(({ id, name, connected, schemaVerified, columns, expectedName }) => ({
        id,
        name: name || expectedName,
        connected,
        schemaVerified: !!schemaVerified,
        columnCount: Array.isArray(columns) ? columns.length : 0,
        columns: Array.isArray(columns) ? columns.map(({ key, type, required, size, array }) => ({
          key, type, required, size, array
        })) : []
      }))
    }));

    return res.json({
      ok: true,
      message: allTablesConnected
        ? "Secure connection and existing ERP table checks passed."
        : "Database is accessible, but one or more configured ERP tables could not be read.",
      user: { id: user.$id, email: user.email },
      database: { id: database.$id, name: database.name },
      tables: tableChecks,
      allSchemasVerified: tableChecks.every((table) => table.connected && table.schemaVerified),
      allTablesConnected
    }, 200, cors);
  } catch (e) {
    error(e);
    return res.json({ ok: false, message: "Unexpected backend error. Check the function execution logs." }, 500, cors);
  }
};
