-- Link every goods receipt to its approved purchase order line.
-- This supports partial receipts and prevents over-receipt across multiple GRNs.
ALTER TABLE grn_headers ADD COLUMN IF NOT EXISTS purchase_order_id uuid;
ALTER TABLE grn_lines ADD COLUMN IF NOT EXISTS purchase_order_line_id uuid;

ALTER TABLE grn_headers DROP CONSTRAINT IF EXISTS grn_headers_purchase_order_fk;
ALTER TABLE grn_headers ADD CONSTRAINT grn_headers_purchase_order_fk
 FOREIGN KEY(company_id,purchase_order_id) REFERENCES purchase_order_headers(company_id,id);

ALTER TABLE grn_lines DROP CONSTRAINT IF EXISTS grn_lines_purchase_order_line_fk;
ALTER TABLE grn_lines ADD CONSTRAINT grn_lines_purchase_order_line_fk
 FOREIGN KEY(company_id,purchase_order_line_id) REFERENCES purchase_order_lines(company_id,id);

CREATE INDEX IF NOT EXISTS idx_grn_headers_purchase_order ON grn_headers(company_id,purchase_order_id);
CREATE INDEX IF NOT EXISTS idx_grn_lines_purchase_order_line ON grn_lines(company_id,purchase_order_line_id);
