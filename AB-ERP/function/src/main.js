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

    const dbResponse = await fetch(base + "/databases/" + encodeURIComponent(databaseId), {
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

    return res.json({
      ok: true,
      message: "Secure connection test passed.",
      user: { id: user.$id, email: user.email },
      database: { id: database.$id, name: database.name }
    }, 200, cors);
  } catch (e) {
    error(e);
    return res.json({ ok: false, message: "Unexpected backend error. Check the function execution logs." }, 500, cors);
  }
};
