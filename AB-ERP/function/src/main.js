const crypto = require("node:crypto");
const { buildAuditLogData, buildSourceStockMovement, calculateLotBalance, stockBalanceRowId, buildStockBalanceData } = require("./transaction-helpers");
const ALLOWED_ORIGIN = "https://asishbahalia98-create.github.io";
const TABLES = {
  companies: { id: "6b1abd0c00111379fe76", name: "Companies", adminOnly: true },
  users: { id: "6b1ac452000da3cb04fd", name: "Users" },
  materials: { id: "6b1ac5ae000ded8cd3f7", name: "Material Master" },
  grn: { id: "6b1ac71400259438b2ff", name: "GRN Inward" },
  issues: { id: "6b1ac8c1003920dab4ce", name: "Material Issue" },
  production_orders: { id: "6b1bc52b00014ef01a9f", name: "Production Orders", readOnly: true },
  production_consumption: { id: "6b1bcb2d00118220a944", name: "Production Consumption", readOnly: true },
  production_returns: { id: "6b1bcd3f00366b77bbbc", name: "Production Returns", readOnly: true },
  dispatch: { id: "6b1bceea0008b559ddfc", name: "Dispatch", readOnly: true },
  stock_ledger: { id: "6b1bd3f1002ae30d27f2", name: "Stock Ledger", readOnly: true },
  stock_balances: { id: "6b1be4d20018d8a9ca8a", name: "Stock Balances", readOnly: true },
  audit_logs: { id: "6b1bd6f30000545c6649", name: "Audit Logs", readOnly: true }
};
const MASTER_ADMIN_USER_ID = String(process.env.MASTER_ADMIN_USER_ID || "").trim();
const json = (value) => JSON.stringify(value);
const queryEqual = (key, value) => json({ method: "equal", attribute: key, values: [value] });

module.exports = async ({ req, res, log, error }) => {
  const origin = req.headers.origin || "";
  const cors = {
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Appwrite-User-JWT",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Credentials": "true",
    "Vary": "Origin"
  };
  if (origin && origin !== ALLOWED_ORIGIN) return res.json({ ok: false, message: "Origin not allowed" }, 403, cors);
  if (req.method === "OPTIONS") return res.text("", 204, cors);

  const endpoint = process.env.APPWRITE_ENDPOINT;
  const projectId = process.env.APPWRITE_PROJECT_ID;
  const databaseId = process.env.APPWRITE_DATABASE_ID;
  const apiKey = process.env.APPWRITE_API_KEY;
  if (!endpoint || !projectId || !databaseId || !apiKey) {
    return res.json({ ok: false, message: "Function environment variables are incomplete." }, 500, cors);
  }

  const base = endpoint.replace(/\/$/, "");
  const headers = { "X-Appwrite-Project": projectId, "X-Appwrite-Key": apiKey, "Content-Type": "application/json" };
  const appwrite = async (path, options = {}) => {
    const response = await fetch(base + path, { ...options, headers: { ...headers, ...(options.headers || {}) } });
    const raw = await response.text();
    let payload = {};
    try { payload = raw ? JSON.parse(raw) : {}; } catch (_) { payload = { message: raw }; }
    if (!response.ok) {
      const detail = String(payload.message || payload.type || "No error message returned").replace(/[\\r\\n]+/g, " ").slice(0, 240);
      const e = new Error("Appwrite " + response.status + " at " + path + ": " + detail);
      e.status = response.status;
      e.appwriteType = payload.type || "";
      throw e;
    }
    return payload;
  };
  const tablePath = (id) => "/tablesdb/" + encodeURIComponent(databaseId) + "/tables/" + encodeURIComponent(id);
  const getColumns = async (id) => {
    const result = await appwrite(tablePath(id) + "/columns?limit=100");
    return result.columns || [];
  };
  const listRows = async (id, queries = [], options = {}) => {
    const limit = Math.max(1, Math.min(100, Number(options.limit) || 100));
    const offset = Math.max(0, Math.min(1000000, Number(options.offset) || 0));
    return appwrite(tablePath(id) + "/rows/query", {
      method: "POST", body: json({ queries, limit, offset, total: options.total === true })
    });
  };
  let authenticatedUserId = "";
  let authenticatedCompanyId = "";
  const writeAuditLog = async ({ action, module, recordId, referenceNo, before, after, auditCompanyId }) => {
    const auditTable = TABLES.audit_logs;
    const auditColumns = await getColumns(auditTable.id);
    const auditKeys = new Set(auditColumns.map(column => column.key));
    const data = buildAuditLogData({
      action, module, record_id: recordId, reference_no: referenceNo,
      before_json: before == null ? null : before,
      after_json: after == null ? null : after
    }, { companyId: auditCompanyId || authenticatedCompanyId, userId: authenticatedUserId }, auditKeys);
    await appwrite(tablePath(auditTable.id) + "/rows", {
      method: "POST",
      body: json({ rowId: crypto.randomUUID().replace(/-/g, ""), data })
    });
  };

  try {
    const h = Object.entries(req.headers || {});
    const jwtHeader = h.find(([k]) => k.toLowerCase() === "x-appwrite-user-jwt");
    const authHeader = h.find(([k]) => k.toLowerCase() === "authorization");
    const bearer = authHeader && String(authHeader[1] || "").match(/^Bearer\s+(.+)$/i);
    const jwt = (jwtHeader && jwtHeader[1]) || (bearer && bearer[1]);
    if (!jwt) return res.json({ ok: false, message: "Please sign in first." }, 401, cors);

    const authResponse = await fetch(base + "/account", {
      headers: { "X-Appwrite-Project": projectId, "X-Appwrite-JWT": jwt }
    });
    if (!authResponse.ok) return res.json({ ok: false, message: "Session expired. Please sign in again." }, 401, cors);
    const authUser = await authResponse.json();
    authenticatedUserId = String(authUser.$id || "");
    const email = String(authUser.email || "").trim().toLowerCase();
    if (!email) return res.json({ ok: false, message: "Authenticated account email is unavailable." }, 403, cors);

    const database = await appwrite("/tablesdb/" + encodeURIComponent(databaseId));
    const checks = await Promise.all(Object.entries(TABLES).map(async ([key, table]) => {
      try {
        const actual = await appwrite(tablePath(table.id));
        const columns = await getColumns(table.id);
        return { key, id: actual.$id, name: actual.name || table.name, connected: true, schemaVerified: true,
          columns: columns.map(c => ({ key: c.key, type: c.type, required: !!c.required, size: c.size || null, array: !!c.array })) };
      } catch (e) {
        error("Table check failed for " + table.name + ": " + e.message);
        return { key, id: table.id, name: table.name, connected: false, schemaVerified: false, columns: [] };
      }
    }));

    let profile = null;
    let role = "unmapped";
    let companyId = "";
    const isMasterAdmin = Boolean(MASTER_ADMIN_USER_ID) && authUser.$id === MASTER_ADMIN_USER_ID;
    if (isMasterAdmin) {
      role = "master_admin";
      companyId = "*";
    } else {
      const usersTable = TABLES.users;
      const userRows = await listRows(usersTable.id, [queryEqual("auth_user_id", authUser.$id)]);
      const matches = userRows.rows || [];
      if (matches.length !== 1) {
        return res.json({ ok: false, message: matches.length ? "Duplicate ERP user email mapping. Contact administrator." : "Your Appwrite account is not mapped to an active ERP user. Ask the administrator to add your Appwrite User ID in Users.auth_user_id." }, 403, cors);
      }
      profile = matches[0];
      if (String(profile.status || "").trim().toLowerCase() !== "active") {
        return res.json({ ok: false, message: "Your ERP user account is inactive. Contact administrator." }, 403, cors);
      }
      companyId = String(profile.company_id || "");
      role = String(profile.role || "viewer").trim().toLowerCase().replace(/[ -]+/g, "_");
      if (!companyId) return res.json({ ok: false, message: "Your ERP user has no company mapping." }, 403, cors);
    }

    let mustChangePassword = false;
    try {
      const accountDetails = await appwrite("/users/" + encodeURIComponent(authUser.$id));
      mustChangePassword = Array.isArray(accountDetails.labels) && accountDetails.labels.includes("mustchangepassword");
    } catch (detailsError) {
      error("Unable to verify onboarding status: " + detailsError.message);
      return res.json({ ok: false, message: "Unable to verify account onboarding status. Contact administrator." }, 503, cors);
    }
    const allTablesConnected = checks.every(t => t.connected);
    authenticatedCompanyId = companyId;
    const responseBase = {
      ok: true, message: "Authenticated ERP session.",
      user: { id: authUser.$id, email, role, companyId }, mustChangePassword,
      database: { id: database.$id, name: database.name },
      tables: checks, allTablesConnected,
      allSchemasVerified: checks.every(t => t.schemaVerified)
    };

    const path = String(req.path || "/");
    if (req.method === "GET" && (path === "/" || path === "")) return res.json(responseBase, 200, cors);
    if (req.method !== "POST" || path !== "/api") return res.json({ ok: false, message: "Route not found." }, 404, cors);

    const body = req.bodyJson || (() => { try { return JSON.parse(req.bodyRaw || "{}"); } catch (_) { return {}; } })();
    const action = String(body.action || "");
    if (mustChangePassword && action !== "complete_first_login") {
      return res.json({ ok: false, message: "You must set a new password before using ERP.", mustChangePassword: true }, 403, cors);
    }
    const moduleKey = String(body.module || "");
    if (action === "create_user") {
      if (role !== "master_admin") return res.json({ ok: false, message: "Only Master Admin can provision new ERP users." }, 403, cors);
      const data = body.data && typeof body.data === "object" ? body.data : {};
      const name = String(data.user_name || "").trim();
      const userEmail = String(data.email || "").trim().toLowerCase();
      const targetCompanyId = String(data.company_id || "").trim();
      const targetRole = String(data.role || "sub_user").trim().toLowerCase().replace(/[ -]+/g, "_");
      if (!name || !userEmail || !targetCompanyId) return res.json({ ok: false, message: "Name, email and company are required." }, 400, cors);
      if (!["company_admin", "sub_user", "viewer"].includes(targetRole)) return res.json({ ok: false, message: "Invalid user role." }, 400, cors);
      const companyMatch = await listRows(TABLES.companies.id, [queryEqual("$id", targetCompanyId)], { limit: 1 });
      if (!(companyMatch.rows || []).length) return res.json({ ok: false, message: "Selected company was not found." }, 400, cors);
      const existing = await listRows(TABLES.users.id, [queryEqual("email", userEmail)], { limit: 1 });
      if ((existing.rows || []).length) return res.json({ ok: false, message: "An ERP user profile already exists for this email." }, 409, cors);
      const chosenPassword = String(data.password || "");
      if (chosenPassword.length < 8 || chosenPassword.length > 256) return res.json({ ok: false, message: "Password must be between 8 and 256 characters." }, 400, cors);
      // Reuse an existing Auth account with the exact same email instead of creating a duplicate.
      const authQuery = encodeURIComponent(json({ method: "equal", attribute: "email", values: [userEmail] }));
      const authMatches = await appwrite("/users?queries[]=" + authQuery + "&limit=10");
      const exactMatches = (authMatches.users || []).filter(item =>
        String(item.email || "").trim().toLowerCase() === userEmail
      );
      if (exactMatches.length > 1) {
        return res.json({ ok: false, message: "Multiple Appwrite Auth accounts use this email. Resolve the duplicate accounts before provisioning." }, 409, cors);
      }
      const reusedAuthAccount = exactMatches.length === 1;
      let authUser;
      if (reusedAuthAccount) {
        authUser = exactMatches[0];
        await appwrite("/users/" + encodeURIComponent(authUser.$id) + "/password", {
          method: "PATCH", body: json({ password: chosenPassword })
        });
        try {
          await appwrite("/users/" + encodeURIComponent(authUser.$id) + "/sessions", { method: "DELETE" });
        } catch (sessionError) {
          error("Existing employee sessions could not be revoked for " + authUser.$id + ": " + sessionError.message);
          return res.json({ ok: false, message: "Existing Auth account was found, but its sessions could not be safely revoked. Contact administrator before retrying." }, 503, cors);
        }
      } else {
        authUser = await appwrite("/users", { method: "POST", body: json({
          userId: crypto.randomUUID().replace(/-/g, ""), email: userEmail, password: chosenPassword, name
        }) });
      }
      try {
        const userColumns = await getColumns(TABLES.users.id);
        const keys = new Set(userColumns.map(c => c.key));
        const profileData = {
          company_id: targetCompanyId, user_name: name, email: userEmail, role: targetRole,
          status: "Active", permissions: "",
          created_at: new Date().toISOString(), auth_user_id: authUser.$id
        };
        for (const key of Object.keys(profileData)) if (!keys.has(key)) delete profileData[key];
        if (!keys.has("auth_user_id") || !keys.has("company_id") || !keys.has("email")) {
          throw new Error("Users table must contain auth_user_id, company_id and email columns before provisioning.");
        }
        const savedProfile = await appwrite(tablePath(TABLES.users.id) + "/rows", {
          method: "POST", body: json({ rowId: crypto.randomUUID().replace(/-/g, ""), data: profileData })
        });
        try {
          await writeAuditLog({ action: "create", module: "users", recordId: savedProfile.$id,
            referenceNo: userEmail, before: null, after: { ...profileData, auth_user_id: authUser.$id },
            auditCompanyId: targetCompanyId });
        } catch (auditError) { error("User provisioning audit failed: " + auditError.message); }

        return res.json({ ok: true, user: { id: authUser.$id, email: userEmail, name, role: targetRole },
          reusedAuthAccount, message: reusedAuthAccount
            ? "Existing Appwrite account linked to the new ERP profile with the administrator-selected password."
            : "User created with the administrator-selected password." }, 200, cors);
      } catch (provisionError) {
        if (!reusedAuthAccount) {
          try { await appwrite("/users/" + encodeURIComponent(authUser.$id), { method: "DELETE" }); } catch (rollbackError) {
            error("Failed to roll back newly created Appwrite user " + authUser.$id + ": " + rollbackError.message);
          }
        }
        throw provisionError;
      }
    }
    if (action === "reset_user_password") {
      if (role !== "master_admin") {
        return res.json({ ok: false, message: "Only Master Admin can reset employee passwords." }, 403, cors);
      }
      const rowId = String(body.rowId || "").trim();
      if (!rowId) return res.json({ ok: false, message: "User Master rowId is required." }, 400, cors);
      const profileResult = await listRows(TABLES.users.id, [queryEqual("$id", rowId)], { limit: 1 });
      const profile = (profileResult.rows || [])[0];
      if (!profile) return res.json({ ok: false, message: "Employee record was not found in User Master." }, 404, cors);
      const targetUserId = String(profile.auth_user_id || "").trim();
      const targetEmail = String(profile.email || "").trim().toLowerCase();
      if (!targetUserId || !targetEmail) {
        return res.json({ ok: false, message: "Employee record is missing Auth User ID or email. Password reset blocked." }, 409, cors);
      }
      if (targetUserId === authUser.$id || targetUserId === MASTER_ADMIN_USER_ID) {
        return res.json({ ok: false, message: "This account cannot be reset through the employee reset action." }, 403, cors);
      }
      if (String(profile.status || "").trim().toLowerCase() !== "active") {
        return res.json({ ok: false, message: "Inactive employee accounts cannot be reset. Activate the employee first." }, 409, cors);
      }
      const target = await appwrite("/users/" + encodeURIComponent(targetUserId));
      if (String(target.email || "").trim().toLowerCase() !== targetEmail) {
        return res.json({ ok: false, message: "User Master email does not match the linked Appwrite account. Reset blocked." }, 409, cors);
      }
      const generatedPassword = "AB@" + crypto.randomBytes(18).toString("base64url") + "9!";
      const existingLabels = Array.isArray(target.labels) ? target.labels : [];
      await appwrite("/users/" + encodeURIComponent(targetUserId) + "/password", {
        method: "PATCH", body: json({ password: generatedPassword })
      });
      // This is a normal reusable password, not a forced first-login password.
      if (existingLabels.includes("mustchangepassword")) {
        await appwrite("/users/" + encodeURIComponent(targetUserId) + "/labels", {
          method: "PUT", body: json({ labels: existingLabels.filter(label => label !== "mustchangepassword") })
        });
      }
      let sessionsRevoked = true;
      let warning;
      try {
        await appwrite("/users/" + encodeURIComponent(targetUserId) + "/sessions", { method: "DELETE" });
      } catch (sessionError) {
        sessionsRevoked = false;
        warning = "Password was reset and first-login protection is active, but existing sessions could not be revoked. Ask the employee to log out.";
        error("Employee session revocation failed for user " + targetUserId + ": " + sessionError.message);
      }
      try {
        await writeAuditLog({
          action: "reset_password", module: "users", recordId: rowId,
          referenceNo: targetEmail, before: { email: targetEmail, status: profile.status },
          after: { email: targetEmail, mustChangePassword: false, sessionsRevoked },
          auditCompanyId: profile.company_id || "*"
        });
      } catch (auditError) {
        error("Password reset audit failed for user " + targetUserId + ": " + auditError.message);
      }
      return res.json({
        ok: true, user: { id: targetUserId, email: targetEmail },
        generatedPassword, sessionsRevoked, warning,
        message: "Password reset completed. Temporary password is returned once."
      }, 200, cors);
    }
    if (action === "complete_first_login") {
      const details = await appwrite("/users/" + encodeURIComponent(authUser.$id));
      const labels = Array.isArray(details.labels) ? details.labels : [];
      if (!labels.includes("mustchangepassword")) return res.json({ ok: true, message: "Password setup already completed." }, 200, cors);
      const createdAt = Date.parse(details.$createdAt || "");
      const passwordUpdatedAt = Date.parse(details.passwordUpdate || "");
      if (!Number.isFinite(passwordUpdatedAt) || !Number.isFinite(createdAt) || passwordUpdatedAt <= createdAt) {
        return res.json({ ok: false, message: "New password change could not yet be verified. Please sign in again and retry." }, 409, cors);
      }
      await appwrite("/users/" + encodeURIComponent(authUser.$id) + "/labels", {
        method: "PUT", body: json({ labels: labels.filter(label => label !== "mustchangepassword") })
      });
      return res.json({ ok: true, message: "Password updated. ERP access enabled." }, 200, cors);
    }
    const table = TABLES[moduleKey];
    if (!table) return res.json({ ok: false, message: "This module is not provisioned yet: " + moduleKey }, 409, cors);
    if (moduleKey === "users" && !["master_admin", "company_admin"].includes(role)) return res.json({ ok: false, message: "User Master is available only to Company Admin and Master Admin." }, 403, cors);
    if (table.readOnly && action !== "list") return res.json({ ok: false, message: "This module is read-only until secure transaction posting and stock validation are completed." }, 403, cors);
    if (table.adminOnly && role !== "master_admin") return res.json({ ok: false, message: "Only Master Admin can access this module." }, 403, cors);
    if (!["master_admin", "company_admin", "sub_user", "viewer"].includes(role)) {
      return res.json({ ok: false, message: "Your ERP role is not authorized." }, 403, cors);
    }
    if (role === "viewer" && action !== "list") return res.json({ ok: false, message: "Viewer role is read-only." }, 403, cors);
    if (role === "sub_user" && action !== "list") return res.json({ ok: false, message: "Sub-user write access has not been explicitly configured." }, 403, cors);

    const companyQueries = role === "master_admin" || table.adminOnly ? [] : [queryEqual("company_id", companyId)];
    const columns = await getColumns(table.id);
    const columnKeys = new Set(columns.map(c => c.key));
    const companyScoped = !table.adminOnly && columnKeys.has("company_id");
    const scopedQueries = companyScoped && role !== "master_admin" ? [queryEqual("company_id", companyId)] : companyQueries;

    if (action === "list") {
      const limit = Math.max(1, Math.min(100, Number(body.limit) || 50));
      const offset = Math.max(0, Math.min(1000000, Number(body.offset) || 0));
      const result = await listRows(table.id, scopedQueries, { limit, offset, total: true });
      const rows = (result.rows || []).filter(row => role === "master_admin" || table.adminOnly || !companyScoped || String(row.company_id) === companyId);
      const total = Number.isFinite(Number(result.total)) ? Number(result.total) : offset + rows.length;
      return res.json({ ok: true, rows, total, offset, limit, hasMore: offset + rows.length < total }, 200, cors);
    }

    if (moduleKey === "users" && action !== "list" && role !== "master_admin") return res.json({ ok: false, message: "Only Master Admin can change User Master records." }, 403, cors);

    if (action === "post_stock") {
      if (process.env.STOCK_POSTING_ENABLED !== "true") {
        return res.json({ ok: false, message: "Live stock posting is disabled until Appwrite runtime and concurrency tests are completed." }, 403, cors);
      }
      if (!["grn", "issues"].includes(moduleKey)) return res.json({ ok: false, message: "Only GRN Inward and Material Issue can be posted." }, 400, cors);
      if (!["master_admin", "company_admin"].includes(role)) return res.json({ ok: false, message: "Only authorized administrators can post stock." }, 403, cors);
      const sourceId = String(body.rowId || "");
      if (!sourceId) return res.json({ ok: false, message: "rowId is required." }, 400, cors);
      const sourceResult = await listRows(table.id, [...scopedQueries, queryEqual("$id", sourceId)], { limit: 1 });
      const source = (sourceResult.rows || [])[0];
      if (!source) return res.json({ ok: false, message: "Source record not found in your company." }, 404, cors);
      const sourceCompanyId = String(source.company_id || (role === "master_admin" ? "" : companyId));
      if (!sourceCompanyId || (role !== "master_admin" && sourceCompanyId !== companyId)) {
        return res.json({ ok: false, message: "Source company could not be verified." }, 403, cors);
      }

      const ledger = TABLES.stock_ledger, balances = TABLES.stock_balances, audit = TABLES.audit_logs;
      const [ledgerColumns, balanceColumns, auditColumns] = await Promise.all([
        getColumns(ledger.id), getColumns(balances.id), getColumns(audit.id)
      ]);
      const ledgerKeys = new Set(ledgerColumns.map(c => c.key));
      const balanceKeys = new Set(balanceColumns.map(c => c.key));
      const auditKeys = new Set(auditColumns.map(c => c.key));
      const movement = buildSourceStockMovement(moduleKey, source, { companyId: sourceCompanyId, userId: authUser.$id }, ledgerKeys);

      const duplicate = await listRows(ledger.id, [queryEqual("$id", movement.rowId)], { limit: 1 });
      if ((duplicate.rows || []).length) {
        const prior = duplicate.rows[0];
        if (prior.transaction_key !== movement.transactionKey) return res.json({ ok: false, message: "Idempotency row ID collision. Posting blocked." }, 409, cors);
        return res.json({ ok: true, alreadyPosted: true, ledgerRowId: movement.rowId, message: "Stock movement already posted; no duplicate balance update was made." }, 200, cors);
      }

      const balanceId = stockBalanceRowId(sourceCompanyId, source.material_code, source.lot_number, source.unit);
      const balancePath = tablePath(balances.id) + "/rows/" + encodeURIComponent(balanceId);
      let currentBalance = null;
      try { currentBalance = await appwrite(balancePath); }
      catch (e) { if (e.status !== 404) throw e; }
      const incoming = Number(movement.data.quantity_in || 0), outgoing = Number(movement.data.quantity_out || 0);
      const now = new Date().toISOString();
      let balanceOperation;
      if (!currentBalance) {
        if (outgoing > 0) return res.json({ ok: false, message: "Stock balance row does not exist. Issue posting is blocked until inward stock is posted." }, 409, cors);
        const balanceData = buildStockBalanceData({
          material_code: source.material_code, material_name: source.material_name,
          lot_number: source.lot_number, grn_number: source.grn_number || "",
          unit: source.unit, available_qty: incoming, created_at: now, updated_at: now
        }, { companyId: sourceCompanyId }, balanceKeys);
        balanceOperation = { action: "create", databaseId, tableId: balances.id, rowId: balanceId, data: balanceData };
      } else {
        if (String(currentBalance.company_id) !== sourceCompanyId ||
            String(currentBalance.material_code) !== String(source.material_code) ||
            String(currentBalance.lot_number) !== String(source.lot_number) ||
            String(currentBalance.unit) !== String(source.unit) ||
            !Number.isFinite(Number(currentBalance.available_qty)) || Number(currentBalance.available_qty) < 0) {
          return res.json({ ok: false, message: "Existing Stock Balances row does not match the source or contains invalid quantity." }, 409, cors);
        }
        if (outgoing > Number(currentBalance.available_qty)) {
          return res.json({ ok: false, message: "Insufficient stock. Available: " + currentBalance.available_qty + " " + source.unit }, 409, cors);
        }
        balanceOperation = incoming > 0
          ? { action: "increment", databaseId, tableId: balances.id, rowId: balanceId, data: { column: "available_qty", value: incoming } }
          : { action: "decrement", databaseId, tableId: balances.id, rowId: balanceId, data: { column: "available_qty", value: outgoing, min: 0 } };
      }

      const auditData = buildAuditLogData({
        action: "post_stock", module: moduleKey, record_id: movement.rowId,
        reference_no: movement.data.reference_no, before_json: currentBalance || null,
        after_json: { balanceRowId: balanceId, quantityIn: incoming, quantityOut: outgoing, unit: source.unit }
      }, { companyId: sourceCompanyId, userId: authUser.$id }, auditKeys);
      const auditRowId = crypto.randomUUID().replace(/-/g, "");
      const operations = [
        { action: "create", databaseId, tableId: ledger.id, rowId: movement.rowId, data: movement.data },
        ...(currentBalance ? [{ action: "update", databaseId, tableId: balances.id, rowId: balanceId, data: { updated_at: now } }] : []),
        balanceOperation,
        { action: "create", databaseId, tableId: audit.id, rowId: auditRowId, data: auditData }
      ];
      const transaction = await appwrite("/tablesdb/transactions", { method: "POST", body: json({ ttl: 60 }) });
      try {
        await appwrite("/tablesdb/transactions/" + encodeURIComponent(transaction.$id) + "/operations", {
          method: "POST", body: json({ operations })
        });
        const committed = await appwrite("/tablesdb/transactions/" + encodeURIComponent(transaction.$id), {
          method: "PATCH", body: json({ commit: true })
        });
        if (committed.status !== "committed") throw new Error("Appwrite transaction did not reach committed status.");
      } catch (transactionError) {
        try {
          await appwrite("/tablesdb/transactions/" + encodeURIComponent(transaction.$id), {
            method: "PATCH", body: json({ rollback: true })
          });
        } catch (_) {}
        throw transactionError;
      }
      return res.json({ ok: true, posted: true, ledgerRowId: movement.rowId, balanceRowId: balanceId,
        transactionId: transaction.$id, message: "Stock Ledger, Stock Balances and Audit Logs committed atomically." }, 200, cors);
    }

    if (action === "preview_post") {
      if (!["grn", "issues"].includes(moduleKey)) {
        return res.json({ ok: false, message: "Only GRN Inward and Material Issue can be previewed." }, 400, cors);
      }
      if (!["master_admin", "company_admin"].includes(role)) {
        return res.json({ ok: false, message: "Only authorized administrators can preview stock posting." }, 403, cors);
      }
      const sourceId = String(body.rowId || "");
      if (!sourceId) return res.json({ ok: false, message: "rowId is required." }, 400, cors);
      const sourceResult = await listRows(table.id, [...scopedQueries, queryEqual("$id", sourceId)], { limit: 1 });
      const source = (sourceResult.rows || [])[0];
      if (!source) return res.json({ ok: false, message: "Source record not found in your company." }, 404, cors);

      const sourceCompanyId = String(source.company_id || (role === "master_admin" ? "" : companyId));
      if (!sourceCompanyId) return res.json({ ok: false, message: "Source record has no company_id; posting preview is blocked." }, 409, cors);
      const ledger = TABLES.stock_ledger;
      const ledgerColumns = await getColumns(ledger.id);
      const ledgerKeys = new Set(ledgerColumns.map(column => column.key));
      const movement = buildSourceStockMovement(moduleKey, source, { companyId: sourceCompanyId, userId: authUser.$id }, ledgerKeys);

      const existing = await listRows(ledger.id, [queryEqual("$id", movement.rowId)], { limit: 1 });
      if ((existing.rows || []).length) {
        const row = existing.rows[0];
        if (row.transaction_key !== movement.transactionKey) {
          return res.json({ ok: false, message: "Idempotency row ID collision detected. Posting is blocked." }, 409, cors);
        }
        return res.json({ ok: true, preview: true, alreadyPosted: true, ledgerRowId: movement.rowId,
          message: "This source document already has a matching stock ledger movement." }, 200, cors);
      }

      const lotQueries = [
        queryEqual("company_id", sourceCompanyId),
        queryEqual("material_code", source.material_code),
        queryEqual("lot_number", source.lot_number)
      ];
      const ledgerRows = [];
      for (let offset = 0; offset < 1000000; offset += 100) {
        const page = await listRows(ledger.id, lotQueries, { limit: 100, offset });
        const batch = page.rows || [];
        ledgerRows.push(...batch);
        if (batch.length < 100) break;
      }
      const balanceBefore = calculateLotBalance(ledgerRows, source.unit);
      const incoming = Number(movement.data.quantity_in || 0);
      const outgoing = Number(movement.data.quantity_out || 0);
      if (outgoing > balanceBefore) {
        return res.json({ ok: false, preview: true, canPost: false, balanceBefore,
          requestedQty: outgoing, unit: source.unit,
          message: "Insufficient lot balance. Stock posting is blocked." }, 409, cors);
      }
      return res.json({ ok: true, preview: true, canPost: true, alreadyPosted: false,
        sourceModule: moduleKey, sourceRowId: sourceId, ledgerRowId: movement.rowId,
        transactionType: movement.data.transaction_type, referenceNo: movement.data.reference_no,
        materialCode: movement.data.material_code, lotNumber: movement.data.lot_number,
        quantityIn: incoming, quantityOut: outgoing, unit: movement.data.unit,
        balanceBefore, balanceAfter: balanceBefore + incoming - outgoing,
        message: "Preview only. No stock or source record has been changed. Live posting remains disabled pending concurrency-safe transaction controls." }, 200, cors);
    }

    if (!["create", "update", "delete"].includes(action)) return res.json({ ok: false, message: "Unknown action." }, 400, cors);
    const canWrite = role === "master_admin" || role === "company_admin";
    if (!canWrite) return res.json({ ok: false, message: "Your role does not allow this operation." }, 403, cors);

    const rowId = String(body.rowId || "");
    if (action !== "create" && !rowId) return res.json({ ok: false, message: "rowId is required." }, 400, cors);
    let beforeRecord = null;
    if (action !== "create") {
      const filters = [...scopedQueries, queryEqual("$id", rowId)];
      const found = await listRows(table.id, filters);
      beforeRecord = (found.rows || [])[0] || null;
      if (!beforeRecord) return res.json({ ok: false, message: "Record not found in your company." }, 404, cors);
    }

    if (action === "delete") {
      if (role !== "master_admin" && role !== "company_admin") return res.json({ ok: false, message: "Delete is not allowed." }, 403, cors);
      await appwrite(tablePath(table.id) + "/rows/" + encodeURIComponent(rowId), { method: "DELETE" });
      let auditLogged = true;
      try {
        await writeAuditLog({
          action: "delete", module: moduleKey, recordId: rowId,
          referenceNo: beforeRecord.reference_no || beforeRecord.grn_number || beforeRecord.issue_number || beforeRecord.production_no || beforeRecord.dispatch_no,
          before: beforeRecord, after: null,
          auditCompanyId: beforeRecord.company_id || (role === "master_admin" ? "*" : companyId)
        });
      } catch (auditError) {
        auditLogged = false;
        error("Audit log write failed after delete " + moduleKey + "/" + rowId + ": " + auditError.message);
      }
      return res.json({ ok: true, deleted: rowId, auditLogged,
        warning: auditLogged ? undefined : "Record deleted, but its audit log could not be saved. Contact administrator." }, 200, cors);
    }

    const input = body.data && typeof body.data === "object" && !Array.isArray(body.data) ? body.data : {};
    const clean = {};
    const requestedCompanyId = String(input.company_id || "").trim();
    for (const [key, value] of Object.entries(input)) {
      if (key.startsWith("$") || key === "company_id" || !columnKeys.has(key)) continue;
      clean[key] = value;
    }
    if (companyScoped) {
      if (role !== "master_admin") {
        clean.company_id = companyId;
      } else {
        const targetCompanyId = requestedCompanyId || String(beforeRecord && beforeRecord.company_id || "").trim();
        if (!targetCompanyId) {
          return res.json({ ok: false, message: "Please select a company before saving this record." }, 400, cors);
        }
        const companyMatch = await listRows(TABLES.companies.id, [queryEqual("$id", targetCompanyId)], { limit: 1 });
        if (!(companyMatch.rows || []).length) {
          return res.json({ ok: false, message: "Selected company was not found. Please choose a valid company." }, 400, cors);
        }
        clean.company_id = targetCompanyId;
      }
    }
    if (columnKeys.has("created_at") && action === "create" && !clean.created_at) clean.created_at = new Date().toISOString();
    if (!Object.keys(clean).length) return res.json({ ok: false, message: "No valid fields were supplied." }, 400, cors);

    let saved;
    if (action === "create") {
      saved = await appwrite(tablePath(table.id) + "/rows", {
        method: "POST", body: json({ rowId: crypto.randomUUID().replace(/-/g, ""), data: clean })
      });
    } else {
      saved = await appwrite(tablePath(table.id) + "/rows/" + encodeURIComponent(rowId), {
        method: "PATCH", body: json({ data: clean })
      });
    }
    let auditLogged = true;
    try {
      await writeAuditLog({
        action, module: moduleKey, recordId: saved.$id || rowId,
        referenceNo: clean.reference_no || clean.grn_number || clean.issue_number || clean.production_no || clean.dispatch_no ||
          (beforeRecord && (beforeRecord.reference_no || beforeRecord.grn_number || beforeRecord.issue_number || beforeRecord.production_no || beforeRecord.dispatch_no)),
        before: action === "update" ? beforeRecord : null,
        after: saved,
        auditCompanyId: saved.company_id || clean.company_id || (beforeRecord && beforeRecord.company_id) || (role === "master_admin" ? "*" : companyId)
      });
    } catch (auditError) {
      auditLogged = false;
      error("Audit log write failed after " + action + " " + moduleKey + "/" + (saved.$id || rowId) + ": " + auditError.message);
    }
    return res.json({ ok: true, row: saved, auditLogged,
      warning: auditLogged ? undefined : "Record saved, but its audit log could not be saved. Contact administrator." }, 200, cors);
  } catch (e) {
    error("ERP request failed: " + e.message);
    const status = e.status && e.status >= 400 && e.status < 600 ? e.status : 500;
    // Return a bounded diagnostic without credentials, JWTs, request bodies or secrets.
    const diagnostic = String(e.message || "Unknown backend error").replace(/[\\r\\n]+/g, " ").slice(0, 320);
    return res.json({ ok: false, message: diagnostic, code: e.appwriteType || undefined }, status, cors);
  }
};