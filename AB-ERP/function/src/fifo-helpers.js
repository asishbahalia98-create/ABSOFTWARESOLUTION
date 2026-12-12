"use strict";

/**
 * Build a deterministic FIFO allocation from verified stock-ledger rows.
 * Only GRN receipt movements create eligible lots. Opening balances and
 * adjustments are intentionally excluded until separately verified.
 *
 * The caller MUST scope rows to one company and one material before calling.
 */
function allocateFifoLots(ledgerRows, requestedQty, options = {}) {
  const rows = Array.isArray(ledgerRows) ? ledgerRows : [];
  const qty = Number(requestedQty);
  const unit = String(options.unit || "").trim();
  const asOf = options.asOf ? new Date(options.asOf) : new Date();

  if (!Number.isFinite(qty) || qty <= 0) throw new Error("Requested FIFO quantity must be greater than zero");
  if (!unit) throw new Error("A stock unit is required for FIFO allocation");
  if (Number.isNaN(asOf.getTime())) throw new Error("FIFO asOf date is invalid");

  const lots = new Map();
  for (const row of rows) {
    const type = String(row.transaction_type || "").trim().toUpperCase();
    const lotNo = String(row.lot_number || "").trim();
    const rowUnit = String(row.unit || "").trim();
    if (!lotNo || rowUnit !== unit) continue;

    // Opening stock is deliberately never treated as FIFO stock.
    if (type === "OPENING" || type === "OPENING_STOCK" || type === "OPENING_BALANCE") continue;

    const incoming = Number(row.quantity_in || 0);
    const outgoing = Number(row.quantity_out || 0);
    if (!Number.isFinite(incoming) || !Number.isFinite(outgoing) || incoming < 0 || outgoing < 0 ||
        (incoming > 0 && outgoing > 0)) {
      throw new Error("Invalid stock-ledger quantity for lot " + lotNo);
    }

    const key = lotNo + "::" + rowUnit;
    if (!lots.has(key)) lots.set(key, {
      lotNumber: lotNo,
      unit: rowUnit,
      grnNumber: String(row.grn_number || "").trim(),
      receivedAt: null,
      receivedQty: 0,
      issuedQty: 0,
      blocked: false,
      qualityHold: false,
      expired: false
    });
    const lot = lots.get(key);

    if (incoming > 0 && type === "GRN") {
      const rawDate = row.transaction_date || row.transaction_at || row.grn_date || row.created_at || row.$createdAt;
      const receivedAt = rawDate ? new Date(rawDate) : null;
      if (!receivedAt || Number.isNaN(receivedAt.getTime())) {
        throw new Error("GRN receipt date is missing or invalid for lot " + lotNo);
      }
      lot.receivedQty += incoming;
      if (!lot.receivedAt || receivedAt < lot.receivedAt) lot.receivedAt = receivedAt;
      if (!lot.grnNumber) lot.grnNumber = String(row.grn_number || "").trim();
      const status = String(row.status || row.lot_status || "").trim().toLowerCase();
      const quality = String(row.quality_status || row.quality_hold || "").trim().toLowerCase();
      lot.blocked ||= ["blocked", "block", "inactive", "rejected"].includes(status);
      lot.qualityHold ||= ["hold", "quality hold", "on hold", "true", "1", "rejected"].includes(quality);
      const expiry = row.expiry_date || row.expiry_at;
      if (expiry) {
        const expiryDate = new Date(expiry);
        if (Number.isNaN(expiryDate.getTime())) throw new Error("Invalid expiry date for lot " + lotNo);
        lot.expired ||= expiryDate < asOf;
      }
    }
    // Consume every recorded outbound movement against the same lot.
    if (outgoing > 0) lot.issuedQty += outgoing;
  }

  const eligible = [...lots.values()]
    .map(lot => ({ ...lot, availableQty: lot.receivedQty - lot.issuedQty }))
    .filter(lot => lot.receivedQty > 0 && lot.availableQty > 1e-9 &&
      !lot.blocked && !lot.qualityHold && !lot.expired && lot.receivedAt)
    .sort((a, b) => a.receivedAt - b.receivedAt || a.lotNumber.localeCompare(b.lotNumber));

  let remaining = qty;
  const allocations = [];
  for (const lot of eligible) {
    if (remaining <= 1e-9) break;
    const take = Math.min(remaining, lot.availableQty);
    allocations.push({
      lotNumber: lot.lotNumber,
      grnNumber: lot.grnNumber,
      receivedAt: lot.receivedAt.toISOString(),
      availableBefore: lot.availableQty,
      quantity: take,
      unit
    });
    remaining -= take;
  }

  return {
    requestedQty: qty,
    allocatedQty: qty - Math.max(0, remaining),
    remainingQty: Math.max(0, remaining),
    canAllocate: remaining <= 1e-9,
    allocations
  };
}

module.exports = { allocateFifoLots };
