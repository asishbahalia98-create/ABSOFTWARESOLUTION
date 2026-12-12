"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { allocateFifoLots } = require("../src/fifo-helpers");

const grn = (lot, date, incoming, extra = {}) => ({
  transaction_type: "GRN", lot_number: lot, grn_number: "G-" + lot,
  transaction_date: date, quantity_in: incoming, quantity_out: 0, unit: "kg", ...extra
});
const issue = (lot, outgoing) => ({
  transaction_type: "ISSUE", lot_number: lot, quantity_in: 0, quantity_out: outgoing, unit: "kg"
});

test("allocates by GRN receipt date, not by lot number", () => {
  const result = allocateFifoLots([
    grn("LOT-Z", "2026-02-02T10:00:00Z", 8),
    grn("LOT-A", "2026-01-02T10:00:00Z", 5)
  ], 7, { unit: "kg", asOf: "2026-03-01T00:00:00Z" });
  assert.equal(result.canAllocate, true);
  assert.deepEqual(result.allocations.map(x => [x.lotNumber, x.quantity]), [["LOT-A", 5], ["LOT-Z", 2]]);
});

test("supports partial lot consumption and reports shortage", () => {
  const result = allocateFifoLots([grn("L1", "2026-01-01", 3)], 5, { unit: "kg" });
  assert.equal(result.canAllocate, false);
  assert.equal(result.allocatedQty, 3);
  assert.equal(result.remainingQty, 2);
});

test("subtracts previous outbound movements from each lot", () => {
  const result = allocateFifoLots([
    grn("L1", "2026-01-01", 10), issue("L1", 7),
    grn("L2", "2026-01-02", 10)
  ], 5, { unit: "kg" });
  assert.deepEqual(result.allocations.map(x => [x.lotNumber, x.quantity]), [["L1", 3], ["L2", 2]]);
});

test("skips expired, blocked and quality-hold lots", () => {
  const result = allocateFifoLots([
    grn("EXPIRED", "2026-01-01", 10, { expiry_date: "2026-01-31" }),
    grn("BLOCKED", "2026-01-02", 10, { status: "Blocked" }),
    grn("HOLD", "2026-01-03", 10, { quality_status: "Hold" }),
    grn("GOOD", "2026-01-04", 10)
  ], 4, { unit: "kg", asOf: "2026-02-01T00:00:00Z" });
  assert.deepEqual(result.allocations.map(x => x.lotNumber), ["GOOD"]);
});

test("does not treat unverified opening stock as FIFO-eligible", () => {
  const result = allocateFifoLots([
    { transaction_type: "OPENING_BALANCE", lot_number: "OLD", quantity_in: 50, quantity_out: 0, unit: "kg" },
    grn("NEW", "2026-01-04", 5)
  ], 5, { unit: "kg" });
  assert.deepEqual(result.allocations.map(x => x.lotNumber), ["NEW"]);
});

test("rejects invalid quantities and missing GRN receipt dates", () => {
  assert.throws(() => allocateFifoLots([], 0, { unit: "kg" }), /greater than zero/);
  assert.throws(() => allocateFifoLots([grn("L1", "", 2)], 1, { unit: "kg" }), /receipt date/);
});
