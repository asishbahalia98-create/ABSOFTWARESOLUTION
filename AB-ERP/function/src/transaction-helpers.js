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



function buildSourceStockMovement(moduleKey, source, context, ledgerColumns) {
  if (!["grn", "issues"].includes(moduleKey)) throw new Error("Only GRN and Material Issue can be previewed for stock posting");
  const companyId = String(context && context.companyId || "").trim();
  const userId = String(context && context.userId || "").trim();
  const sourceId = String(source && source.$id || "").trim();
  if (!companyId || !userId || !sourceId) throw new Error("Trusted company, user and source record are required");

  const quantity = Number(source.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("Source quantity must be greater than zero");
  const materialCode = String(source.material_code || "").trim();
  const materialName = String(source.material_name || "").trim();
  const lotNumber = String(source.lot_number || "").trim();
  const unit = String(source.unit || "").trim();
  const referenceNo = String(moduleKey === "grn" ? source.grn_number : source.issue_number || "").trim();
  if (!materialCode || !materialName || !lotNumber || !unit || !referenceNo) {
    throw new Error("Source record is missing material, lot, unit or document number");
  }

  const transactionType = moduleKey === "grn" ? "GRN" : "ISSUE";
  const transactionKey = [moduleKey.toUpperCase(), companyId, sourceId].join(":");
  const movement = {
    transaction_key: transactionKey,
    transaction_type: transactionType,
    reference_no: referenceNo,
    material_code: materialCode,
    material_name: materialName,
    lot_number: lotNumber,
    quantity_in: moduleKey === "grn" ? quantity : 0,
    quantity_out: moduleKey === "issues" ? quantity : 0,
    unit,
    transaction_at: source.grn_date || source.issue_date || source.$createdAt || new Date().toISOString(),
    grn_number: source.grn_number || "",
    machine_number: source.machine_number || ""
  };
  return {
    transactionKey,
    rowId: stockLedgerRowId(transactionKey),
    data: buildStockLedgerData(movement, { companyId, userId }, ledgerColumns)
  };
}


function stockBalanceRowId(companyId, materialCode, lotNumber, unit) {
  const parts = [companyId, materialCode, lotNumber, unit].map(value => String(value || "").trim());
  if (parts.some(value => !value)) throw new Error("Company, material, lot and unit are required for a stock balance key");
  return createHash("sha256").update(JSON.stringify(parts), "utf8").digest("hex").slice(0, 32);
}

function buildStockBalanceData(input, context, availableColumns) {
  const columns = availableColumns instanceof Set ? availableColumns : new Set(availableColumns || []);
  const companyId = String(context && context.companyId || "").trim();
  if (!companyId) throw new Error("Trusted company context is required");
  const data = {
    company_id: companyId,
    material_code: String(input && input.material_code || "").trim(),
    material_name: String(input && input.material_name || "").trim(),
    lot_number: String(input && input.lot_number || "").trim(),
    unit: String(input && input.unit || "").trim(),
    available_qty: Number(input && input.available_qty),
    updated_at: String(input && input.updated_at || new Date().toISOString()),
    created_at: String(input && input.created_at || new Date().toISOString())
  };
  if (!data.material_code || !data.material_name || !data.lot_number || !data.unit) {
    throw new Error("Material, lot and unit are required for a stock balance");
  }
  if (!Number.isFinite(data.available_qty) || data.available_qty < 0) {
    throw new Error("Available stock must be a finite non-negative number");
  }
  if (columns.has("grn_number") && input && input.grn_number) data.grn_number = String(input.grn_number).trim();
  return Object.fromEntries(Object.entries(data).filter(([key]) => columns.has(key)));
}

function calculateLotBalance(ledgerRows, expectedUnit) {
  const unit = String(expectedUnit || "").trim();
  let quantity = 0;
  for (const row of ledgerRows || []) {
    if (String(row.unit || "").trim() !== unit) {
      throw new Error("Lot contains mixed units; stock cannot be safely calculated");
    }
    const incoming = Number(row.quantity_in || 0);
    const outgoing = Number(row.quantity_out || 0);
    if (!Number.isFinite(incoming) || !Number.isFinite(outgoing) || incoming < 0 || outgoing < 0 ||
        (incoming > 0 && outgoing > 0)) {
      throw new Error("Existing stock ledger contains an invalid movement");
    }
    quantity += incoming - outgoing;
  }
  if (quantity < -1e-9) throw new Error("Existing stock ledger has a negative lot balance");
  return Math.max(0, quantity);
}

module.exports = { stockLedgerRowId, stockBalanceRowId, buildStockBalanceData, buildStockLedgerData, buildAuditLogData, buildSourceStockMovement, calculateLotBalance };
