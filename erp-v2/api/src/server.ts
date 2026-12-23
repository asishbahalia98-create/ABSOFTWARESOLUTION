import express from "express";
import helmet from "helmet";
import cors from "cors";
import { Pool } from "pg";
import bcrypt from "bcryptjs";
import { authenticate, issueToken, requirePermission } from "./auth.js";
import { createInventoryRouter } from "./inventory.js";
import { createPurchasingRouter } from "./purchasing.js";
import { createProductionRouter } from "./production.js";
import { createOperationsRouter } from "./operations.js";
import { createPpcRouter } from "./ppc.js";
import { createBillingRouter } from "./billing.js";
import { createApprovalsRouter } from "./approvals.js";
import { createDashboardRouter } from "./dashboard.js";
import { createAuditMiddleware, createWorkflowApprovalGate } from "./workflow.js";

const app = express();
const port = Number(process.env.PORT ?? 4000);
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 15 });
const auth = authenticate(pool);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const passwordOk = (value: unknown): value is string =>
  typeof value === "string" && value.length >= 10 && value.length <= 200;

type LoginAttempt = { windowStartedAt: number; failures: number; blockedUntil: number };
const loginAttempts = new Map<string, LoginAttempt>();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_FAILURES = 8;

app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: process.env.WEB_ORIGIN?.split(",") ?? false }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/v1/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ success: true, data: { service: "ab-erp-v2-api", database: "connected" } });
  } catch {
    res.status(503).json({ success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Database connection unavailable" } });
  }
});

// Public one-time first-admin setup. The frontend does not need a shared bootstrap secret:
// a transaction-scoped advisory lock makes registration atomic, and the first company closes this endpoint.
app.post("/api/v1/setup/bootstrap", async (req, res) => {
  const { companyName, companyCode, fullName, email, password } = req.body ?? {};
  if (![companyName, companyCode, fullName].every(v => typeof v === "string" && v.trim()) ||
      typeof email !== "string" || !emailPattern.test(email) || !passwordOk(password)) {
    return res.status(400).json({ success: false, error: { code: "INVALID_INPUT", message: "Company, administrator details, valid email and a password of at least 10 characters are required" } });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(726194203)");
    const existing = await client.query("SELECT 1 FROM companies LIMIT 1");
    if (existing.rowCount) {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, error: { code: "ALREADY_INITIALIZED", message: "ERP setup has already been initialized" } });
    }
    const company = await client.query(
      "INSERT INTO companies(company_code,company_name) VALUES($1,$2) RETURNING id",
      [companyCode.trim().toUpperCase(), companyName.trim()]
    );
    // The AFTER INSERT trigger's function-local GUC is restored on return.
    // Set the tenant context explicitly for the remaining bootstrap statements.
    await client.query("SELECT set_config('app.company_id',$1,true)", [company.rows[0].id]);
    await client.query(
      "INSERT INTO warehouse_locations(company_id,location_code,location_name,location_type) VALUES($1,'RM-WH','Raw Material Warehouse','raw_material'),($1,'FG-WH','Finished Goods Warehouse','finished_goods'),($1,'WIP-WH','WIP Warehouse','work_in_progress'),($1,'ASSY-WH','Assembly Warehouse','assy'),($1,'REWORK-WH','Rework Warehouse','rework') ON CONFLICT(company_id,location_code) DO NOTHING",
      [company.rows[0].id]
    );
    const user = await client.query(
      "INSERT INTO app_users(full_name,email,password_hash) VALUES($1,lower($2),$3) RETURNING id",
      [fullName.trim(), email.trim(), await bcrypt.hash(password, 12)]
    );
    const role = await client.query(
      "INSERT INTO roles(company_id,role_name,role_code,is_system_role) VALUES($1,'Company Admin','company_admin',true) RETURNING id",
      [company.rows[0].id]
    );
    const membership = await client.query(
      "INSERT INTO company_users(company_id,user_id,role_id) VALUES($1,$2,$3) RETURNING id",
      [company.rows[0].id, user.rows[0].id, role.rows[0].id]
    );
    await client.query(
      "INSERT INTO role_module_permissions(role_id,module_id,can_view,can_create,can_edit,can_approve,can_export) SELECT $1,id,true,true,true,true,true FROM modules ON CONFLICT DO NOTHING",
      [role.rows[0].id]
    );
    await client.query("COMMIT");
    const token = issueToken({ userId: user.rows[0].id, companyId: company.rows[0].id, companyUserId: membership.rows[0].id, roleId: role.rows[0].id, roleCode: "company_admin" });
    return res.status(201).json({ success: true, data: { token, user: { id: user.rows[0].id, fullName: fullName.trim(), email: email.trim().toLowerCase() }, company: { id: company.rows[0].id, code: companyCode.trim().toUpperCase(), name: companyName.trim() } } });
  } catch (error) {
    await client.query("ROLLBACK");
    const pgError = error as { code?: string };
    if (pgError.code === "23505") return res.status(409).json({ success: false, error: { code: "DUPLICATE_VALUE", message: "Company code or email already exists" } });
    return res.status(500).json({ success: false, error: { code: "SETUP_FAILED", message: "Unable to initialize ERP" } });
  } finally { client.release(); }
});

app.post("/api/v1/auth/login", async (req, res) => {
  const { companyCode, email, password } = req.body ?? {};
  if (typeof companyCode !== "string" || typeof email !== "string" || typeof password !== "string") {
    return res.status(400).json({ success: false, error: { code: "INVALID_INPUT", message: "Company code, email and password are required" } });
  }
  const attemptKey = [req.ip, companyCode.trim().toUpperCase(), email.trim().toLowerCase()].join("|");
  const now = Date.now();
  const previousAttempt = loginAttempts.get(attemptKey);
  if (previousAttempt && previousAttempt.blockedUntil > now) {
    const retryAfter = Math.max(1, Math.ceil((previousAttempt.blockedUntil - now) / 1000));
    res.setHeader("Retry-After", String(retryAfter));
    return res.status(429).json({ success: false, error: { code: "LOGIN_RATE_LIMITED", message: "Too many unsuccessful sign-in attempts. Please wait 15 minutes before trying again." } });
  }
  if (loginAttempts.size > 2000) {
    for (const [key, value] of loginAttempts) {
      if (now - value.windowStartedAt > LOGIN_WINDOW_MS && value.blockedUntil <= now) loginAttempts.delete(key);
    }
  }
  try {
    const result = await pool.query(
      `SELECT u.id AS user_id,u.full_name,u.email,u.password_hash,
              c.id AS company_id,c.company_code,c.company_name,
              cu.id AS company_user_id,cu.status AS membership_status,
              r.id AS role_id,r.role_code
       FROM app_users u
       JOIN company_users cu ON cu.user_id=u.id
       JOIN companies c ON c.id=cu.company_id
       JOIN roles r ON r.id=cu.role_id
       WHERE lower(u.email)=lower($1) AND upper(c.company_code)=upper($2)
         AND u.status='active' AND cu.status='active'
       LIMIT 1`,
      [email.trim(), companyCode.trim()]
    );
    const row = result.rows[0];
    if (!row?.password_hash || !(await bcrypt.compare(password, row.password_hash))) {
      const current = loginAttempts.get(attemptKey);
      const state = current && now - current.windowStartedAt < LOGIN_WINDOW_MS
        ? current
        : { windowStartedAt: now, failures: 0, blockedUntil: 0 };
      state.failures += 1;
      if (state.failures >= MAX_LOGIN_FAILURES) state.blockedUntil = now + LOGIN_WINDOW_MS;
      loginAttempts.set(attemptKey, state);
      return res.status(401).json({ success: false, error: { code: "LOGIN_FAILED", message: "Company code, email or password is incorrect" } });
    }
    loginAttempts.delete(attemptKey);
    await pool.query("UPDATE app_users SET last_login_at=now() WHERE id=$1", [row.user_id]);
    const moduleResult = await pool.query(
      `SELECT m.module_code,m.module_name,COALESCE(p.can_view,false) AS can_view,
              COALESCE(p.can_create,false) AS can_create,COALESCE(p.can_edit,false) AS can_edit,
              COALESCE(p.can_approve,false) AS can_approve,COALESCE(p.can_export,false) AS can_export,
              COALESCE(p.can_delete,false) AS can_delete
       FROM modules m LEFT JOIN role_module_permissions p ON p.module_id=m.id AND p.role_id=$1
       ORDER BY m.module_name`,
      [row.role_id]
    );
    const modules = row.role_code === "company_admin"
      ? moduleResult.rows.map(item => ({ ...item, can_view: true, can_create: true, can_edit: true, can_approve: true, can_export: true, can_delete: true }))
      : moduleResult.rows.filter(item => item.module_code !== "user_management" && item.module_code !== "company_settings");
    const token = issueToken({ userId: row.user_id, companyId: row.company_id, companyUserId: row.company_user_id, roleId: row.role_id, roleCode: row.role_code });
    return res.json({ success: true, data: { token, user: { id: row.user_id, fullName: row.full_name, email: row.email, role: row.role_code }, company: { id: row.company_id, code: row.company_code, name: row.company_name }, modules } });
  } catch {
    return res.status(500).json({ success: false, error: { code: "LOGIN_UNAVAILABLE", message: "Unable to sign in right now" } });
  }
});

app.get("/api/v1/auth/me", auth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT u.id,u.full_name,u.email,c.id AS company_id,c.company_code,c.company_name,
              r.role_code
       FROM app_users u JOIN company_users cu ON cu.user_id=u.id
       JOIN companies c ON c.id=cu.company_id JOIN roles r ON r.id=cu.role_id
       WHERE u.id=$1 AND cu.id=$2 AND cu.company_id=$3 AND cu.status='active'`,
      [req.auth!.userId, req.auth!.companyUserId, req.auth!.companyId]
    );
    if (!result.rowCount) return res.status(401).json({ success: false, error: { code: "MEMBERSHIP_INACTIVE", message: "Company access is no longer active" } });
    return res.json({ success: true, data: result.rows[0] });
  } catch {
    return res.status(500).json({ success: false, error: { code: "PROFILE_FAILED", message: "Unable to load profile" } });
  }
});

app.get("/api/v1/access/modules", auth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT m.module_code,m.module_name,
              COALESCE(p.can_view,false) AS can_view,
              COALESCE(p.can_create,false) AS can_create,
              COALESCE(p.can_edit,false) AS can_edit,
              COALESCE(p.can_approve,false) AS can_approve,
              COALESCE(p.can_export,false) AS can_export,
              COALESCE(p.can_delete,false) AS can_delete
       FROM modules m LEFT JOIN role_module_permissions p
         ON p.module_id=m.id AND p.role_id=$1
       ORDER BY m.module_name`,
      [req.auth!.roleId]
    );
    const modules = req.auth!.roleCode === "company_admin"
      ? result.rows.map(row => ({ ...row, can_view: true, can_create: true, can_edit: true, can_approve: true, can_export: true, can_delete: true }))
      : result.rows.filter(row => row.module_code !== "user_management" && row.module_code !== "company_settings");
    return res.json({ success: true, data: modules });
  } catch {
    return res.status(500).json({ success: false, error: { code: "ACCESS_LOAD_FAILED", message: "Unable to load module permissions" } });
  }
});


app.use("/api/v1", auth, createAuditMiddleware(pool), createWorkflowApprovalGate(pool));

// Company-scoped global record search; users only see modules they can view.
app.get("/api/v1/search", async (req, res) => {
  const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (query.length < 2) return res.json({ success: true, data: [] });
  if (query.length > 80) return res.status(400).json({ success: false, error: { code: "SEARCH_TOO_LONG", message: "Search text must be 80 characters or fewer" } });
  try {
    const permissions = req.auth!.roleCode === "company_admin"
      ? await pool.query("SELECT module_code FROM modules")
      : await pool.query("SELECT m.module_code FROM modules m JOIN role_module_permissions p ON p.module_id=m.id WHERE p.role_id=$1 AND p.can_view=true", [req.auth!.roleId]);
    const allowed = new Set(permissions.rows.map(row => String(row.module_code)));
    const moduleForTable = (name: string): string | null => {
      if (name === "customers") return allowed.has("sales") ? "sales" : "dispatch";
      if (/(material|grn|issue|stock|warehouse|lot)/.test(name)) return "inventory";
      if (/(purchase|supplier|requisition)/.test(name)) return "purchase";
      if (/production/.test(name)) return "production";
      if (/(ppc|production_plan)/.test(name)) return "ppc";
      if (/(dispatch|pod|customer|sales)/.test(name)) return "dispatch";
      if (/(quality|qa)/.test(name)) return "quality";
      if (/(machine|maintenance)/.test(name)) return "machines";
      if (/(finance|invoice|payment|account)/.test(name)) return "finance";
      if (/(daily_task|tasks)/.test(name)) return "tasks";
      if (/(approval|audit)/.test(name)) return "approvals";
      return null;
    };
    const tables = await pool.query(`SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name IN ('company_id','id') GROUP BY table_name HAVING COUNT(DISTINCT column_name)=2 ORDER BY table_name`);
    const excluded = new Set(["app_users","companies","company_users","roles","modules","role_module_permissions","schema_migrations"]);
    const pattern = "%" + query + "%";
    const results: Array<{id:string;module:string;moduleLabel:string;label:string;reference:string;status:string|null}> = [];
    for (const item of tables.rows) {
      const table = String(item.table_name), module = moduleForTable(table);
      if (!module || !allowed.has(module) || excluded.has(table) || !/^[a-z][a-z0-9_]{0,62}$/.test(table)) continue;
      const found = await pool.query(`SELECT to_jsonb(t) AS record FROM public."${table}" t WHERE t.company_id=$1 AND to_jsonb(t)::text ILIKE $2 ORDER BY t.id DESC LIMIT 3`, [req.auth!.companyId, pattern]);
      for (const item of found.rows) {
        const record = item.record as Record<string, unknown>;
        const label = ["material_name","customer_name","supplier_name","machine_name","task_title","dispatch_number","grn_number","issue_number","po_number","inspection_number","invoice_number","document_number","plan_number","name","title","full_name"].map(key => record[key]).find(value => typeof value === "string" && value.trim()) ?? table.replaceAll("_"," ");
        const reference = ["material_code","customer_code","supplier_code","dispatch_number","grn_number","issue_number","po_number","invoice_number","document_number","inspection_number","employee_code","reference_number"].map(key => record[key]).find(value => typeof value === "string" && value.trim()) ?? String(record.id ?? "");
        results.push({id:String(record.id ?? ""),module,moduleLabel:module.replaceAll("_"," "),label:String(label),reference:String(reference),status:typeof record.status==="string"?record.status:null});
      }
      if (results.length >= 30) break;
    }
    return res.json({success:true,data:results.slice(0,30)});
  } catch {
    return res.status(500).json({success:false,error:{code:"SEARCH_FAILED",message:"Unable to search company records right now"}});
  }
});


app.post("/api/v1/auth/change-password",auth,async(req,res)=>{
 const {currentPassword,newPassword}=req.body??{};
 if(typeof currentPassword!=="string"||!passwordOk(newPassword))return res.status(400).json({success:false,error:{code:"INVALID_PASSWORD",message:"Current password and a new password of at least 10 characters are required"}});
 try{const current=await pool.query("SELECT password_hash FROM app_users WHERE id=$1 AND status='active'",[req.auth!.userId]);if(!current.rowCount||!current.rows[0].password_hash||!(await bcrypt.compare(currentPassword,current.rows[0].password_hash)))return res.status(401).json({success:false,error:{code:"CURRENT_PASSWORD_INVALID",message:"Current password is incorrect"}});await pool.query("UPDATE app_users SET password_hash=$1 WHERE id=$2",[await bcrypt.hash(newPassword,12),req.auth!.userId]);return res.json({success:true,data:{changed:true}});}catch{return res.status(500).json({success:false,error:{code:"PASSWORD_CHANGE_FAILED",message:"Unable to change password"}});}
});
app.post("/api/v1/users/:companyUserId/reset-password",auth,requirePermission(pool,"user_management","edit"),async(req,res)=>{
 const {newPassword}=req.body??{};if(!uuidPattern.test(String(req.params.companyUserId))||!passwordOk(newPassword))return res.status(400).json({success:false,error:{code:"INVALID_RESET",message:"Select a valid sub-user and enter a password of at least 10 characters"}});
 try{const target=await pool.query(`SELECT cu.user_id FROM company_users cu JOIN roles r ON r.id=cu.role_id AND r.company_id=cu.company_id WHERE cu.id=$1 AND cu.company_id=$2 AND cu.status='active' AND r.role_code='sub_user'`,[req.params.companyUserId,req.auth!.companyId]);if(!target.rowCount)return res.status(404).json({success:false,error:{code:"USER_NOT_FOUND",message:"Active sub-user not found in this company"}});await pool.query("UPDATE app_users SET password_hash=$1,status='active' WHERE id=$2",[await bcrypt.hash(newPassword,12),target.rows[0].user_id]);return res.json({success:true,data:{companyUserId:req.params.companyUserId,passwordReset:true}});}catch{return res.status(500).json({success:false,error:{code:"PASSWORD_RESET_FAILED",message:"Unable to reset sub-user password"}});}
});
app.patch("/api/v1/users/:companyUserId/status",auth,requirePermission(pool,"user_management","edit"),async(req,res)=>{
 const status=req.body?.status;if(!uuidPattern.test(String(req.params.companyUserId))||!["active","inactive"].includes(status))return res.status(400).json({success:false,error:{code:"INVALID_USER_STATUS",message:"Choose active or inactive status"}});
 const client=await pool.connect();try{await client.query("BEGIN");await client.query("SELECT set_config('app.company_id',$1,true)",[req.auth!.companyId]);const target=await client.query(`SELECT cu.user_id,r.role_code FROM company_users cu JOIN roles r ON r.id=cu.role_id AND r.company_id=cu.company_id WHERE cu.id=$1 AND cu.company_id=$2 FOR UPDATE`,[req.params.companyUserId,req.auth!.companyId]);if(!target.rowCount){await client.query("ROLLBACK");return res.status(404).json({success:false,error:{code:"USER_NOT_FOUND",message:"Company user not found"}});}if(target.rows[0].role_code!=="sub_user"){await client.query("ROLLBACK");return res.status(409).json({success:false,error:{code:"ADMIN_LOCKED",message:"Company Admin status cannot be changed here"}});}await client.query("UPDATE company_users SET status=$1 WHERE company_id=$2 AND id=$3",[status,req.auth!.companyId,req.params.companyUserId]);const active=await client.query("SELECT 1 FROM company_users WHERE user_id=$1 AND status='active' LIMIT 1",[target.rows[0].user_id]);await client.query("UPDATE app_users SET status=$1 WHERE id=$2",[active.rowCount?"active":"disabled",target.rows[0].user_id]);await client.query("COMMIT");return res.json({success:true,data:{companyUserId:req.params.companyUserId,status}});}catch{await client.query("ROLLBACK");return res.status(500).json({success:false,error:{code:"USER_STATUS_FAILED",message:"Unable to update company user status"}});}finally{client.release();}
});

// Company Admin User Master: list only users belonging to the authenticated company.
app.get("/api/v1/users", auth, requirePermission(pool, "user_management", "view"), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT cu.id AS company_user_id,u.id AS user_id,u.full_name,u.email,
              cu.status,cu.employee_code,r.role_code,cu.created_at
       FROM company_users cu
       JOIN app_users u ON u.id=cu.user_id
       JOIN roles r ON r.id=cu.role_id AND r.company_id=cu.company_id
       WHERE cu.company_id=$1
       ORDER BY cu.created_at DESC`,
      [req.auth!.companyId]
    );
    return res.json({ success: true, data: result.rows });
  } catch {
    return res.status(500).json({ success: false, error: { code: "USER_LIST_FAILED", message: "Unable to load company users" } });
  }
});

// Read one sub-user's permissions, scoped to the signed-in company.
app.get("/api/v1/users/:companyUserId/permissions", auth, requirePermission(pool, "user_management", "view"), async (req, res) => {
  try {
    const target = await pool.query(
      `SELECT cu.role_id FROM company_users cu
       JOIN roles r ON r.id=cu.role_id AND r.company_id=cu.company_id
       WHERE cu.id=$1 AND cu.company_id=$2 AND r.role_code='sub_user'`,
      [req.params.companyUserId, req.auth!.companyId]
    );
    if (!target.rowCount) return res.status(404).json({ success: false, error: { code: "USER_NOT_FOUND", message: "Sub-user was not found in this company" } });
    const result = await pool.query(
      `SELECT m.module_code,m.module_name,p.can_view,p.can_create,p.can_edit,p.can_approve,p.can_export,p.can_delete
       FROM modules m LEFT JOIN role_module_permissions p ON p.module_id=m.id AND p.role_id=$1
       WHERE m.module_code NOT IN ('user_management','company_settings')
       ORDER BY m.module_name`,
      [target.rows[0].role_id]
    );
    return res.json({ success: true, data: result.rows });
  } catch {
    return res.status(500).json({ success: false, error: { code: "PERMISSION_LOAD_FAILED", message: "Unable to load sub-user permissions" } });
  }
});

// Replace a sub-user's module permissions. User Management remains Company Admin only.
app.delete("/api/v1/users/:companyUserId",auth,requirePermission(pool,"user_management","delete"),async(req,res)=>{
  if(!uuidPattern.test(String(req.params.companyUserId)))return res.status(400).json({success:false,error:{code:"INVALID_USER_ID",message:"Invalid company user id"}});
  const client=await pool.connect();
  try{await client.query("BEGIN");await client.query("SELECT set_config('app.company_id',$1,true)",[req.auth!.companyId]);const target=await client.query(`SELECT cu.id,cu.user_id,r.role_code FROM company_users cu JOIN roles r ON r.id=cu.role_id AND r.company_id=cu.company_id WHERE cu.company_id=$1 AND cu.id=$2 FOR UPDATE`,[req.auth!.companyId,req.params.companyUserId]);if(!target.rowCount){await client.query("ROLLBACK");return res.status(404).json({success:false,error:{code:"USER_NOT_FOUND",message:"Company user not found"}});}if(target.rows[0].role_code!=="sub_user"){await client.query("ROLLBACK");return res.status(409).json({success:false,error:{code:"ADMIN_LOCKED",message:"Company Admin account cannot be deleted from User Master"}});}await client.query("UPDATE company_users SET status='inactive' WHERE company_id=$1 AND id=$2",[req.auth!.companyId,req.params.companyUserId]);const other=await client.query("SELECT 1 FROM company_users WHERE user_id=$1 AND status='active' LIMIT 1",[target.rows[0].user_id]);if(!other.rowCount)await client.query("UPDATE app_users SET status='disabled' WHERE id=$1",[target.rows[0].user_id]);await client.query("COMMIT");return res.json({success:true,data:{companyUserId:req.params.companyUserId,status:"inactive"}});
  }catch(e){await client.query("ROLLBACK");return res.status(500).json({success:false,error:{code:"USER_DELETE_FAILED",message:"Unable to deactivate company user"}});}finally{client.release();}
});
app.put("/api/v1/users/:companyUserId/permissions", auth, requirePermission(pool, "user_management", "edit"), async (req, res) => {
  const permissions = req.body?.permissions;
  if (!Array.isArray(permissions)) {
    return res.status(400).json({ success: false, error: { code: "INVALID_PERMISSION", message: "A permissions array is required" } });
  }
  const actions = ["view", "create", "edit", "approve", "export", "delete"];
  const seen = new Set<string>();
  for (const item of permissions) {
    if (!item || typeof item.moduleCode !== "string" || seen.has(item.moduleCode) ||
        actions.some(action => item[action] !== undefined && typeof item[action] !== "boolean")) {
      return res.status(400).json({ success: false, error: { code: "INVALID_PERMISSION", message: "Permission list contains an invalid or duplicate module" } });
    }
    seen.add(item.moduleCode);
    if (actions.slice(1).some(action => item[action] === true) && item.view !== true) {
      return res.status(400).json({ success: false, error: { code: "VIEW_REQUIRED", message: "View permission is required for other actions" } });
    }
    if (["user_management", "company_settings"].includes(item.moduleCode)) {
      return res.status(403).json({ success: false, error: { code: "ADMIN_ONLY", message: "Sub-users cannot receive User Management access" } });
    }
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.company_id',$1,true)", [req.auth!.companyId]);
    const target = await client.query(
      `SELECT cu.role_id FROM company_users cu
       JOIN roles r ON r.id=cu.role_id AND r.company_id=cu.company_id
       WHERE cu.id=$1 AND cu.company_id=$2 AND r.role_code='sub_user'
       FOR UPDATE`,
      [req.params.companyUserId, req.auth!.companyId]
    );
    if (!target.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ success: false, error: { code: "USER_NOT_FOUND", message: "Sub-user was not found in this company" } });
    }
    const knownModules = await client.query("SELECT module_code FROM modules");
    const known = new Set(knownModules.rows.map(row => row.module_code));
    if (permissions.some((item: { moduleCode: string }) => !known.has(item.moduleCode))) {
      await client.query("ROLLBACK");
      return res.status(400).json({ success: false, error: { code: "UNKNOWN_MODULE", message: "Permission list contains an unknown module" } });
    }
    const roleId = target.rows[0].role_id;
    await client.query("DELETE FROM role_module_permissions WHERE role_id=$1", [roleId]);
    for (const item of permissions) {
      await client.query(
        `INSERT INTO role_module_permissions(role_id,module_id,can_view,can_create,can_edit,can_approve,can_export,can_delete)
         SELECT $1,id,$3,$4,$5,$6,$7,$8 FROM modules WHERE module_code=$2`,
        [roleId, item.moduleCode, item.view === true, item.create === true, item.edit === true, item.approve === true, item.export === true, item.delete === true]
      );
    }
    await client.query("COMMIT");
    return res.json({ success: true, data: { companyUserId: req.params.companyUserId, updatedModules: permissions.length } });
  } catch {
    await client.query("ROLLBACK");
    return res.status(500).json({ success: false, error: { code: "PERMISSION_UPDATE_FAILED", message: "Unable to update sub-user permissions" } });
  } finally { client.release(); }
});

// Company administrators can create sub-users and choose each module's actions.
app.post("/api/v1/users", auth, requirePermission(pool, "user_management", "create"), async (req, res) => {
  const { fullName, email, password, permissions } = req.body ?? {};
  if (typeof fullName !== "string" || !fullName.trim() || typeof email !== "string" ||
      !emailPattern.test(email) || !passwordOk(password) || !Array.isArray(permissions)) {
    return res.status(400).json({ success: false, error: { code: "INVALID_INPUT", message: "Name, valid email, password (minimum 10 characters) and permissions are required" } });
  }
  const allowedActions = ["view", "create", "edit", "approve", "export", "delete"];
  const seen = new Set<string>();
  for (const item of permissions) {
    if (!item || typeof item.moduleCode !== "string" || seen.has(item.moduleCode) ||
        allowedActions.some(action => item[action] !== undefined && typeof item[action] !== "boolean")) {
      return res.status(400).json({ success: false, error: { code: "INVALID_PERMISSION", message: "Permission list contains an invalid or duplicate module" } });
    }
    seen.add(item.moduleCode);
    if (["create", "edit", "approve", "export", "delete"].some(action => item[action] === true) && item.view !== true) {
      return res.status(400).json({ success: false, error: { code: "VIEW_REQUIRED", message: "View permission is required for other actions" } });
    }
    if (["user_management", "company_settings"].includes(item.moduleCode)) {
      return res.status(400).json({ success: false, error: { code: "ADMIN_ONLY", message: "Sub-users cannot grant user-management access" } });
    }
  }
  const knownModules = await pool.query("SELECT module_code FROM modules");
  const known = new Set(knownModules.rows.map(row => row.module_code));
  if (permissions.some((item: { moduleCode: string }) => !known.has(item.moduleCode))) {
    return res.status(400).json({ success: false, error: { code: "UNKNOWN_MODULE", message: "Permission list contains an unknown module" } });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.company_id',$1,true)", [req.auth!.companyId]);
    const user = await client.query(
      "INSERT INTO app_users(full_name,email,password_hash) VALUES($1,lower($2),$3) RETURNING id",
      [fullName.trim(), email.trim(), await bcrypt.hash(password, 12)]
    );
    const role = await client.query(
      "INSERT INTO roles(company_id,role_name,role_code,is_system_role) VALUES($1,$2,'sub_user',false) RETURNING id",
      [req.auth!.companyId, `Sub User ${user.rows[0].id}`]
    );
    const membership = await client.query(
      "INSERT INTO company_users(company_id,user_id,role_id) VALUES($1,$2,$3) RETURNING id",
      [req.auth!.companyId, user.rows[0].id, role.rows[0].id]
    );
    for (const item of permissions) {
      await client.query(
        `INSERT INTO role_module_permissions(role_id,module_id,can_view,can_create,can_edit,can_approve,can_export,can_delete)
         SELECT $1,id,$3,$4,$5,$6,$7,$8 FROM modules WHERE module_code=$2`,
        [role.rows[0].id, item.moduleCode, item.view === true, item.create === true, item.edit === true, item.approve === true, item.export === true, item.delete === true]
      );
    }
    await client.query("COMMIT");
    return res.status(201).json({ success: true, data: { userId: user.rows[0].id, companyUserId: membership.rows[0].id, role: "sub_user" } });
  } catch (error) {
    await client.query("ROLLBACK");
    const pgError = error as { code?: string };
    if (pgError.code === "23505") return res.status(409).json({ success: false, error: { code: "DUPLICATE_EMAIL", message: "This email is already registered" } });
    return res.status(500).json({ success: false, error: { code: "USER_CREATE_FAILED", message: "Unable to create sub-user" } });
  } finally { client.release(); }
});

app.use("/api/v1", createDashboardRouter(pool, auth));
app.use("/api/v1", createInventoryRouter(pool, auth));
app.use("/api/v1", createPurchasingRouter(pool, auth));
app.use("/api/v1", createProductionRouter(pool, auth));
app.use("/api/v1", createOperationsRouter(pool, auth));
app.use("/api/v1", createPpcRouter(pool, auth));
app.use("/api/v1", createBillingRouter(pool, auth));
app.use("/api/v1", createApprovalsRouter(pool, auth, async approval => {
  const requester = await pool.query(
    `SELECT u.id AS user_id,cu.company_id,cu.id AS company_user_id,cu.role_id,r.role_code
     FROM app_users u JOIN company_users cu ON cu.user_id=u.id
     JOIN roles r ON r.id=cu.role_id AND r.company_id=cu.company_id
     WHERE u.id=$1 AND cu.company_id=$2 AND u.status='active' AND cu.status='active'`,
    [approval.requested_by, approval.company_id]
  );
  const row = requester.rows[0];
  if (!row) return { status: 401, body: { error: { message: "Original requester is no longer active in this company" } } };
  const requesterToken = issueToken({ userId: row.user_id, companyId: row.company_id, companyUserId: row.company_user_id, roleId: row.role_id, roleCode: row.role_code });
  const response = await fetch("http://127.0.0.1:" + port + "/api/v1" + approval.action_path, {
    method: approval.action_method,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + requesterToken, "x-approval-id": approval.id },
    body: JSON.stringify(approval.payload)
  });
  const body = await response.json().catch(() => ({ error: { message: "Transaction endpoint returned an unreadable response" } }));
  return { status: response.status, body };
}));

app.listen(port, "0.0.0.0", () => {
  console.log(`AB ERP API listening on port ${port}`);
});
