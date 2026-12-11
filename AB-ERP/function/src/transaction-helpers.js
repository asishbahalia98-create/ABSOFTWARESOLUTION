"use strict";

const { createHash } = require("node:crypto");

function stockLedgerRowId(transactionKey) {
  const key = String(transactionKey || "").trim();
  if (!key) throw new Error("transaction_key is required");
  // Appwrite row IDs are kept within the platform's 36-character limit.
  // A stable 128-bit prefix makes retries target the same row.
  return createHash("sha256").update(key, "utf8").digest("hex").slice(0, 32);
}

function buildStockLedgerData(input, context, availableColumns) {
  const columns = availableColumns instanceof Set ? availableColumns : new Set(availableColumns || []);
  const companyId = String(context && context.companyId || "").trim();
  const userId = String(context && context.userId || "").trim();
  if (!companyId || !userId) throw new Error("Trusted company and user context are required");

  const transactionKey = String(input && input.transaction_key || "").trim();
  if (!transactionKey) throw new Error("transaction_key is required");

  const quantityIn = Number(input.quantity_in ?? 0);
  const quantityOut = Number(input.quantity_out ?? 0);
  if (!Number.isFinite(quantityIn) || !Number.isFinite(quantityOut) || quantityIn < 0 || quantityOut < 0) {
    throw new Error("Stock quantities must be finite, non-negative numbers");
  }
  if ((quantityIn > 0) === (quantityOut > 0)) {
    throw new Error("Exactly one of quantity_in or quantity_out must be greater than zero");
  }

  const data = {
    transaction_key: transactionKey,
    transaction_type: String(input.transaction_type || "").trim(),
    reference_no: String(input.reference_no || "").trim(),
    material_code: String(input.material_code || "").trim(),
    material_name: String(input.material_name || "").trim(),
    quantity_in: quantityIn,
    quantity_out: quantityOut,
    unit: String(input.unit || "").trim(),
    company_id: companyId,
    created_by: userId,
    created_at: new Date().toISOString()
  };
  if (!data.transaction_type || !data.reference_no || !data.material_code || !data.material_name || !data.unit) {
    throw new Error("Transaction type, reference, material code/name and unit are required");
  }

  // Existing Appwrite table uses transaction_date; the schema plan calls it transaction_at.
  const effectiveDate = input.transaction_at || input.transaction_date || data.created_at;
  if (columns.has("transaction_date")) data.transaction_date = effectiveDate;
  else if (columns.has("transaction_at")) data.transaction_at = effectiveDate;
  if (columns.has("lot_number")) data.lot_number = String(input.lot_number || "");
  if (columns.has("grn_number") && input.grn_number) data.grn_number = String(input.grn_number);
  if (columns.has("production_no") && input.production_no) data.production_no = String(input.production_no);
  if (columns.has("machine_number") && input.machine_number) data.machine_number = String(input.machine_number);

  return Object.fromEntries(Object.entries(data).filter(([key]) => columns.has(key)));
}

function buildAuditLogData(input, context, availableColumns) {
  const columns = availableColumns instanceof Set ? availableColumns : new Set(availableColumns || []);
  const companyId = String(context && context.companyId || "").trim();
  const userId = String(context && context.userId || "").trim();
  if (!companyId || !userId) throw new Error("Trusted company and user context are required");

  const recordId = String(input && input.record_id || "").trim();
  if (!recordId) throw new Error("record_id is required for an audit entry");
  const beforeJson = input.before_json == null ? "" : JSON.stringify(input.before_json);
  const afterJson = input.after_json == null ? "" : JSON.stringify(input.after_json);
  const details = JSON.stringify({ before: input.before_json ?? null, after: input.after_json ?? null });

  const data = {
    company_id: companyId,
    user_id: userId, // Existing table column; schema plan names this actor_user_id.
    action: String(input.action || "").trim(),
    module: String(input.module || "").trim(),
    record_id: recordId,
    created_at: new Date().toISOString(),
    status: "Success",
    details
  };
  if (!data.action || !data.module) throw new Error("Audit action and module are required");
  if (columns.has("reference_no") && input.reference_no) data.reference_no = String(input.reference_no);
  if (columns.has("before_json") && beforeJson) data.before_json = beforeJson;
  if (columns.has("after_json") && afterJson) data.after_json = afterJson;
  return Object.fromEntries(Object.entries(data).filter(([key]) => columns.has(key)));
}

module.exports = { stockLedgerRowId, buildStockLedgerData, buildAuditLogData };
