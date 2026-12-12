const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const backend = fs.readFileSync(path.join(__dirname, "../src/main.js"), "utf8");
const frontend = fs.readFileSync(path.join(__dirname, "../../index.html"), "utf8");

test("backend uses the existing verified Appwrite table IDs", () => {
  for (const id of [
    "6b1abd0c00111379fe76",
    "6b1ac452000da3cb04fd",
    "6b1ac5ae000ded8cd3f7",
    "6b1ac71400259438b2ff",
    "6b1ac8c1003920dab4ce"
  ]) assert.ok(backend.includes(id), "Missing configured table ID: " + id);
});

test("company identity is derived on the server, not accepted from browser writes", () => {
  assert.match(backend, /queryEqual\("company_id",\s*companyId\)/);
  assert.match(backend, /key === "company_id"/);
  assert.match(backend, /clean\.company_id\s*=\s*companyId/);
});

test("write operations are restricted to trusted ERP roles", () => {
  assert.match(backend, /role === "master_admin" \|\| role === "company_admin"/);
  assert.match(backend, /role === "viewer" && action !== "list"/);
  assert.match(backend, /role === "sub_user" && action !== "list"/);
});

test("API keys are not embedded in the browser bundle", () => {
  assert.doesNotMatch(frontend, /APPWRITE_API_KEY|X-Appwrite-Key/);
});

test("new production and dispatch tables use the confirmed Appwrite IDs", () => {
  const ids = [
    "6b1bc52b00014ef01a9f",
    "6b1bcb2d00118220a944",
    "6b1bcd3f00366b77bbbc",
    "6b1bceea0008b559ddfc",
    "6b1bd3f1002ae30d27f2",
    "6b1bd6f30000545c6649",
    "stock_balances"
  ];
  for (const id of ids) assert.ok(backend.includes(id), "Missing new table ID: " + id);
  for (const key of ["production_orders", "production_consumption", "production_returns", "dispatch"]) {
    assert.match(backend, new RegExp(key + ": \\{ id:"));
  }
});

test("new modules are read-only in backend until transaction posting is implemented", () => {
  assert.match(backend, /table\.readOnly && action !== "list"/);
  assert.match(backend, /Production Returns.*readOnly: true/);
  assert.match(backend, /Dispatch.*readOnly: true/);
});

test("Reports page is read-only and clearly labels its inward/issue difference", () => {
  assert.match(frontend, /async function loadBasicReport\(\)/);
  assert.match(frontend, /GRN Inward Qty/);
  assert.match(frontend, /Material Issue Qty/);
  assert.match(frontend, /Difference stock balance nahi hai/);
  assert.match(frontend, /if\(page==='Reports'\)\{loadBasicReport\(\);return;\}/);
});


test("read-only report keeps different units separate", () => {
  assert.match(frontend, /const unit=String\(row\.unit\|\|'—'\)/);
  assert.match(frontend, /code\+'::'\+name\+'::'\+unit/);
  assert.match(frontend, /'Unit'/);
  assert.match(frontend, /item\.unit/);
  assert.match(frontend, /sabhi available pages ke records/);
});


test("list API enforces bounded pagination and reports total rows", () => {
  assert.match(backend, /Math\.min\(100, Number\(options\.limit\) \|\| 100\)/);
  assert.match(backend, /Math\.min\(1000000, Number\(options\.offset\) \|\| 0\)/);
  assert.match(backend, /total: options\.total === true/);
  assert.match(backend, /hasMore: offset \+ rows\.length < total/);
});

test("frontend provides page navigation and fetches every report page", () => {
  assert.match(frontend, /id="pagePrev"/);
  assert.match(frontend, /id="pageNext"/);
  assert.match(frontend, /async function fetchAllRows\(moduleKey\)/);
  assert.match(frontend, /while\(offset<total\)/);
  assert.match(frontend, /call\('list',\{module:moduleKey,offset:currentOffset,limit:pageSize\}\)/);
});


test("frontend hides write controls for read-only roles", () => {
  assert.match(frontend, /const canWrite=\(role==='master_admin'\|\|role==='company_admin'\)&&!c\.readOnly/);
  assert.match(frontend, /if\(canWrite\) td\.appendChild\(button\('Edit'/);
  assert.match(frontend, /classList\.toggle\('hidden',!canWrite/);
  assert.match(frontend, /!config\[moduleKey\]\?\.readOnly/);
});

test("report pagination restores the previously selected module", () => {
  assert.match(frontend, /const previousModule=activeModule/);
  assert.match(frontend, /finally\{activeModule=previousModule;\}/);
});



test("stock balance rows use deterministic company-material-lot-unit IDs", () => {
  const { stockBalanceRowId } = require("../src/transaction-helpers");
  const first = stockBalanceRowId("c1", "RM-1", "LOT-1", "KG");
  assert.equal(first, stockBalanceRowId("c1", "RM-1", "LOT-1", "KG"));
  assert.equal(first.length, 32);
  assert.notEqual(first, stockBalanceRowId("c2", "RM-1", "LOT-1", "KG"));
  assert.notEqual(first, stockBalanceRowId("c1", "RM-1", "LOT-1", "LTR"));
  assert.throws(() => stockBalanceRowId("c1", "RM-1", "", "KG"), /required/);
});

test("stock balance payload trusts company context and validates non-negative quantity", () => {
  const { buildStockBalanceData } = require("../src/transaction-helpers");
  const columns = new Set(["company_id", "material_code", "material_name", "lot_number", "grn_number",
    "unit", "available_qty", "updated_at", "created_at"]);
  const data = buildStockBalanceData({
    company_id: "untrusted-company", material_code: "RM-1", material_name: "Resin",
    lot_number: "LOT-1", grn_number: "GRN-1", unit: "KG", available_qty: 15
  }, { companyId: "trusted-company" }, columns);
  assert.equal(data.company_id, "trusted-company");
  assert.equal(data.available_qty, 15);
  assert.equal(data.grn_number, "GRN-1");
  assert.ok(data.created_at);
  assert.ok(data.updated_at);
  assert.throws(() => buildStockBalanceData({
    material_code: "RM-1", material_name: "Resin", lot_number: "LOT-1", unit: "KG", available_qty: -1
  }, { companyId: "c1" }, columns), /non-negative/);
});

test("stock ledger idempotency keys map to stable Appwrite row IDs", () => {
  const { stockLedgerRowId } = require("../src/transaction-helpers");
  const first = stockLedgerRowId("GRN:company-a:GRN-100:line-1");
  const second = stockLedgerRowId("GRN:company-a:GRN-100:line-1");
  assert.equal(first, second);
  assert.equal(first.length, 32);
  assert.notEqual(first, stockLedgerRowId("GRN:company-a:GRN-100:line-2"));
});

test("stock ledger payload uses trusted company/user and actual transaction_date column", () => {
  const { buildStockLedgerData } = require("../src/transaction-helpers");
  const columns = new Set([
    "transaction_key", "transaction_type", "reference_no", "material_code",
    "material_name", "quantity_in", "quantity_out", "unit", "company_id",
    "created_by", "created_at", "transaction_date", "lot_number", "grn_number"
  ]);
  const data = buildStockLedgerData({
    transaction_key: "GRN:100:line-1", transaction_type: "GRN",
    reference_no: "GRN-100", material_code: "RM-1", material_name: "Raw material",
    quantity_in: 12, quantity_out: 0, unit: "KG", lot_number: "LOT-1",
    transaction_at: "2026-12-11T10:00:00.000Z", company_id: "attacker-company"
  }, { companyId: "trusted-company", userId: "trusted-user" }, columns);
  assert.equal(data.company_id, "trusted-company");
  assert.equal(data.created_by, "trusted-user");
  assert.equal(data.transaction_date, "2026-12-11T10:00:00.000Z");
  assert.equal(data.transaction_key, "GRN:100:line-1");
  assert.equal("transaction_at" in data, false);
});

test("stock ledger payload rejects invalid or ambiguous quantities", () => {
  const { buildStockLedgerData } = require("../src/transaction-helpers");
  const columns = new Set([
    "transaction_key", "transaction_type", "reference_no", "material_code",
    "material_name", "quantity_in", "quantity_out", "unit", "company_id",
    "created_by", "created_at", "transaction_date"
  ]);
  const base = {
    transaction_key: "ISSUE:1", transaction_type: "ISSUE", reference_no: "ISS-1",
    material_code: "RM-1", material_name: "Raw material", unit: "KG"
  };
  assert.throws(() => buildStockLedgerData({ ...base, quantity_in: 0, quantity_out: 0 },
    { companyId: "c1", userId: "u1" }, columns), /Exactly one/);
  assert.throws(() => buildStockLedgerData({ ...base, quantity_in: 1, quantity_out: 1 },
    { companyId: "c1", userId: "u1" }, columns), /Exactly one/);
});

test("audit payload maps actor to existing user_id and stores before/after JSON", () => {
  const { buildAuditLogData } = require("../src/transaction-helpers");
  const columns = new Set([
    "company_id", "user_id", "action", "module", "record_id",
    "reference_no", "before_json", "after_json", "details", "created_at", "status"
  ]);
  const data = buildAuditLogData({
    action: "update", module: "materials", record_id: "row-1",
    reference_no: "MAT-1", before_json: { status: "old" }, after_json: { status: "new" }
  }, { companyId: "trusted-company", userId: "trusted-user" }, columns);
  assert.equal(data.company_id, "trusted-company");
  assert.equal(data.user_id, "trusted-user");
  assert.equal(data.reference_no, "MAT-1");
  assert.deepEqual(JSON.parse(data.before_json), { status: "old" });
  assert.deepEqual(JSON.parse(data.after_json), { status: "new" });
});


test("successful record operations attempt an audit log with before and after snapshots", () => {
  assert.match(backend, /const writeAuditLog = async/);
  assert.match(backend, /buildAuditLogData\(/);
  assert.match(backend, /action, module: moduleKey, recordId:/);
  assert.match(backend, /before: action === "update" \? beforeRecord : null/);
  assert.match(backend, /after: saved/);
  assert.match(backend, /auditLogged/);
  assert.match(backend, /Audit log write failed after/);
});

test("stock ledger remains read-only until a complete posting engine is verified", () => {
  assert.match(backend, /stock_ledger: \{ id: "[^"]+", name: "Stock Ledger", readOnly: true \}/);
  assert.match(backend, /table\.readOnly && action !== "list"/);
});


test("GRN and issue source rows produce stable lot-specific stock movement previews", () => {
  const { buildSourceStockMovement } = require("../src/transaction-helpers");
  const columns = new Set([
    "transaction_key", "transaction_type", "reference_no", "material_code",
    "material_name", "quantity_in", "quantity_out", "unit", "company_id",
    "created_by", "created_at", "transaction_date", "lot_number", "grn_number",
    "machine_number"
  ]);
  const grn = buildSourceStockMovement("grn", {
    $id: "grn-row-1", company_id: "company-a", grn_number: "GRN-1",
    grn_date: "2026-12-11T10:00:00.000Z", material_code: "RM-1",
    material_name: "Resin", lot_number: "LOT-1", quantity: 25, unit: "KG"
  }, { companyId: "company-a", userId: "user-1" }, columns);
  assert.equal(grn.data.transaction_type, "GRN");
  assert.equal(grn.data.quantity_in, 25);
  assert.equal(grn.data.quantity_out, 0);
  assert.equal(grn.data.transaction_date, "2026-12-11T10:00:00.000Z");
  assert.equal(grn.rowId, buildSourceStockMovement("grn", {
    $id: "grn-row-1", company_id: "company-a", grn_number: "GRN-1",
    material_code: "RM-1", material_name: "Resin", lot_number: "LOT-1",
    quantity: 25, unit: "KG"
  }, { companyId: "company-a", userId: "user-1" }, columns).rowId);

  const issue = buildSourceStockMovement("issues", {
    $id: "issue-row-1", company_id: "company-a", issue_number: "ISS-1",
    material_code: "RM-1", material_name: "Resin", lot_number: "LOT-1",
    quantity: 4, unit: "KG"
  }, { companyId: "company-a", userId: "user-1" }, columns);
  assert.equal(issue.data.transaction_type, "ISSUE");
  assert.equal(issue.data.quantity_in, 0);
  assert.equal(issue.data.quantity_out, 4);
});

test("stock balance calculation keeps units separate and blocks negative or mixed-unit lots", () => {
  const { calculateLotBalance } = require("../src/transaction-helpers");
  assert.equal(calculateLotBalance([
    { quantity_in: 20, quantity_out: 0, unit: "KG" },
    { quantity_in: 0, quantity_out: 7, unit: "KG" }
  ], "KG"), 13);
  assert.throws(() => calculateLotBalance([
    { quantity_in: 5, quantity_out: 0, unit: "KG" },
    { quantity_in: 2, quantity_out: 0, unit: "L" }
  ], "KG"), /mixed units/);
  assert.throws(() => calculateLotBalance([
    { quantity_in: 1, quantity_out: 5, unit: "KG" }
  ], "KG"), /invalid movement/);
  assert.throws(() => calculateLotBalance([
    { quantity_in: 0, quantity_out: 5, unit: "KG" }
  ], "KG"), /negative lot balance/);
});

test("backend exposes stock posting preview only and does not write ledger rows from preview", () => {
  assert.match(backend, /action === "preview_post"/);
  assert.match(backend, /Only GRN Inward and Material Issue can be previewed/);
  assert.match(backend, /Preview only\. No stock or source record has been changed/);
  assert.match(backend, /Live posting remains disabled pending concurrency-safe transaction controls/);
});


test("audit logger uses authenticated request context captured before writes", () => {
  assert.match(backend, /let authenticatedUserId = ""/);
  assert.match(backend, /authenticatedUserId = String\(authUser\.\$id \|\| ""\)/);
  assert.match(backend, /authenticatedCompanyId = companyId/);
  const auditLogger = backend.slice(backend.indexOf("const writeAuditLog"), backend.indexOf("try {", backend.indexOf("const writeAuditLog")));
  assert.match(auditLogger, /userId: authenticatedUserId/);
  assert.doesNotMatch(auditLogger, /userId: authUser\.\$id/);
});


test("GRN and issue rows expose an administrator-only stock preview button", () => {
  assert.match(frontend, /async function previewStock\(rowId\)/);
  assert.match(frontend, /call\('preview_post',\{rowId\}\)/);
  assert.match(frontend, /moduleKey==='grn'\|\|moduleKey==='issues'/);
  assert.match(frontend, /button\('Preview Stock',\(\)=>previewStock\(row\.\$id\)\)/);
});


test("stock posting route stages ledger, balance and audit writes in one Appwrite transaction", () => {
  assert.match(backend, /action === "post_stock"/);
  assert.match(backend, /STOCK_POSTING_ENABLED !== "true"/);
  assert.match(backend, /tablesdb\/transactions/);
  assert.match(backend, /action: "increment"/);
  assert.match(backend, /action: "decrement"/);
  assert.match(backend, /min: 0/);
  assert.match(backend, /Stock Ledger, Stock Balances and Audit Logs committed atomically/);
  assert.match(backend, /Idempotency row ID collision/);
  assert.match(backend, /alreadyPosted: true/);
});

test("ERP identity mapping uses Appwrite auth_user_id and configured master admin user ID", () => {
  assert.match(backend, /MASTER_ADMIN_USER_ID/);
  assert.match(backend, /authUser\.\$id === MASTER_ADMIN_USER_ID/);
  assert.match(backend, /queryEqual\("auth_user_id", authUser\.\$id\)/);
  assert.doesNotMatch(backend, /queryEqual\("email", email\)/);
  assert.doesNotMatch(backend, /MASTER_ADMIN_EMAIL/);
});


test("Material Master exposes user-defined minimum, maximum and reorder stock fields without inventing schema columns", () => {
  assert.match(frontend, /minimum_stock.*maximum_stock.*reorder_level/);
  assert.match(frontend, /fields:\['Company ID','Material Code','Material Name','Category','Unit','Minimum Stock','Maximum Stock','Reorder Level','Status'\]/);
  assert.match(frontend, /!fields\.includes\('reorder_level'\)/);
  assert.match(frontend, /existing data unchanged rahega/);
});


test("first-login password verification rejects same-second or unverified password changes", () => {
  assert.match(backend, /const createdAt = Date\.parse\(details\.\$createdAt \|\| ""\)/);
  assert.match(backend, /const passwordUpdatedAt = Date\.parse\(details\.passwordUpdate \|\| ""\)/);
  assert.match(backend, /if \(!Number\.isFinite\(passwordUpdatedAt\) \|\| !Number\.isFinite\(createdAt\) \|\| passwordUpdatedAt <= createdAt\)/);
  assert.ok(backend.indexOf("passwordUpdatedAt <= createdAt") < backend.indexOf("labels: labels.filter(label => label !== \"mustchangepassword\")"),
    "Password timestamp must be verified before the onboarding label is removed.");
});


test("dashboard demo mode renders requested ERP indicators without writing dummy rows", () => {
  assert.match(frontend, /id="showDemoDashboard"/);
  assert.match(frontend, /function showDashboardDemo\(\)/);
  assert.match(frontend, /DEMO MODE · DUMMY DATA ONLY/);
  assert.match(frontend, /demoRMValue/);
  assert.match(frontend, /demoBOPValue/);
  assert.match(frontend, /demoFGValue/);
  assert.match(frontend, /Top 10 Customer Sales/);
  assert.match(frontend, /demoDailyDispatch/);
  assert.match(frontend, /demoMonthlyDispatch/);
  assert.match(frontend, /demoDailyStockValue/);
  assert.match(frontend, /demoMonthlyStockValue/);
  assert.match(frontend, /demoDailyCustomerDispatch/);
  assert.match(frontend, /demoMonthlyCustomerDispatch/);
  assert.match(frontend, /dashboardTaskForm/);
  assert.match(frontend, /dashboardTaskList/);
  assert.match(frontend, /function renderDashboardTasks\(\)/);
  assert.match(frontend, /localStorage\.setItem\(taskStorageKey\(\)/);
  assert.match(frontend, /Mark task complete/);
  const demo = frontend.slice(frontend.indexOf("function showDashboardDemo"), frontend.indexOf("async function loadDashboard"));
  assert.doesNotMatch(demo, /call\(['"](create|update|delete|post_stock)['"]/);
});


test("production dispatch tag generation and PDF dummy lab stays isolated from Appwrite writes", () => {
  assert.match(frontend, /id="moduleDummyLab"/);
  assert.match(frontend, /id="labProductionForm"/);
  assert.match(frontend, /id="labDispatchForm"/);
  assert.match(frontend, /id="labProductionRows"/);
  assert.match(frontend, /id="labDispatchRows"/);
  assert.match(frontend, /function runFullModuleDummyTest\(\)/);
  assert.match(frontend, /function renderLabTags\(\)/);
  assert.match(frontend, /function printLabTags\(\)/);
  assert.match(frontend, /function generateLabPdf\(\)/);
  assert.match(frontend, /Print \/ Save as PDF/);
  assert.match(frontend, /DEMO DATA ONLY/);
  assert.match(frontend, /round\.id='demoRoundCharts'/);
  assert.match(frontend, /Stock Qty Mix/);
  assert.match(frontend, /Today Dispatch Achievement/);
  assert.match(frontend, /id="runModuleDummy"/);
  const lab = frontend.slice(frontend.indexOf("const labProduction"), frontend.indexOf("function taskStorageKey"));
  assert.doesNotMatch(lab, /fetch\(|call\(['"](create|update|delete|post_stock)['"]/);
});
