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
    "6b1bd6f30000545c6649"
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
  assert.match(frontend, /call\('list',\{offset:currentOffset,limit:pageSize\}\)/);
});


test("frontend hides write controls for read-only roles", () => {
  assert.match(frontend, /const canWrite=\(role==='master_admin'\|\|role==='company_admin'\)&&!c\.readOnly/);
  assert.match(frontend, /if\(canWrite\) td\.appendChild\(button\('Edit'/);
  assert.match(frontend, /classList\.toggle\('hidden',!canWrite/);
  assert.match(frontend, /!config\[activeModule\]\?\.readOnly/);
});

test("report pagination restores the previously selected module", () => {
  assert.match(frontend, /const previousModule=activeModule/);
  assert.match(frontend, /finally\{activeModule=previousModule;\}/);
});
