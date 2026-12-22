-- Purchase orders and controlled stock adjustments, both posted only after approval execution.
CREATE TABLE IF NOT EXISTS purchase_order_headers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 po_number varchar(60) NOT NULL,
 po_date date NOT NULL,
 expected_date date,
 supplier_id uuid NOT NULL,
 remarks text,
 status varchar(20) NOT NULL DEFAULT 'approved' CHECK(status IN ('approved','partially_received','received','cancelled')),
 total_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK(total_amount>=0),
 created_by uuid REFERENCES app_users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id), UNIQUE(company_id,po_number),
 FOREIGN KEY(company_id,supplier_id) REFERENCES suppliers(company_id,id)
);
CREATE TABLE IF NOT EXISTS purchase_order_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL, purchase_order_id uuid NOT NULL,
 line_no integer NOT NULL CHECK(line_no>0), material_id uuid NOT NULL,
 quantity numeric(18,3) NOT NULL CHECK(quantity>0), unit_price numeric(18,4) NOT NULL CHECK(unit_price>=0),
 line_total numeric(18,2) NOT NULL CHECK(line_total>=0), created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id), UNIQUE(company_id,purchase_order_id,line_no),
 FOREIGN KEY(company_id,purchase_order_id) REFERENCES purchase_order_headers(company_id,id) ON DELETE CASCADE,
 FOREIGN KEY(company_id,material_id) REFERENCES materials(company_id,id)
);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_company_date ON purchase_order_headers(company_id,po_date DESC);
CREATE TABLE IF NOT EXISTS stock_adjustment_headers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 adjustment_number varchar(60) NOT NULL, adjustment_date date NOT NULL, reason varchar(120) NOT NULL, remarks text,
 status varchar(20) NOT NULL DEFAULT 'posted' CHECK(status IN ('posted','cancelled')),
 created_by uuid REFERENCES app_users(id), created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id), UNIQUE(company_id,adjustment_number)
);
CREATE TABLE IF NOT EXISTS stock_adjustment_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL, adjustment_id uuid NOT NULL,
 line_no integer NOT NULL CHECK(line_no>0), material_id uuid NOT NULL, lot_id uuid,
 direction varchar(3) NOT NULL CHECK(direction IN ('in','out')), lot_number varchar(80),
 quantity numeric(18,3) NOT NULL CHECK(quantity>0), unit_cost numeric(18,4) NOT NULL DEFAULT 0 CHECK(unit_cost>=0),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(company_id,id), UNIQUE(company_id,adjustment_id,line_no),
 FOREIGN KEY(company_id,adjustment_id) REFERENCES stock_adjustment_headers(company_id,id) ON DELETE CASCADE,
 FOREIGN KEY(company_id,material_id) REFERENCES materials(company_id,id),
 FOREIGN KEY(company_id,lot_id) REFERENCES stock_lots(company_id,id)
);
ALTER TABLE stock_lots ADD COLUMN IF NOT EXISTS stock_adjustment_line_id uuid;
ALTER TABLE stock_lots DROP CONSTRAINT IF EXISTS stock_lots_source_check;
ALTER TABLE stock_lots ADD CONSTRAINT stock_lots_source_check CHECK (
 ((grn_line_id IS NOT NULL)::integer + (production_output_line_id IS NOT NULL)::integer +
  (opening_stock_line_id IS NOT NULL)::integer + (stock_adjustment_line_id IS NOT NULL)::integer)=1
);
ALTER TABLE stock_lots ADD CONSTRAINT stock_lots_adjustment_line_fk
 FOREIGN KEY(company_id,stock_adjustment_line_id) REFERENCES stock_adjustment_lines(company_id,id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustment_company_date ON stock_adjustment_headers(company_id,adjustment_date DESC);
CREATE INDEX IF NOT EXISTS idx_stock_adjustment_lines_lot ON stock_adjustment_lines(company_id,lot_id);
ALTER TABLE purchase_order_headers ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_headers FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS purchase_order_headers_company_scope ON purchase_order_headers;
CREATE POLICY purchase_order_headers_company_scope ON purchase_order_headers USING(company_id=nullif(current_setting('app.company_id',true),'')::uuid) WITH CHECK(company_id=nullif(current_setting('app.company_id',true),'')::uuid);
ALTER TABLE purchase_order_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_lines FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS purchase_order_lines_company_scope ON purchase_order_lines;
CREATE POLICY purchase_order_lines_company_scope ON purchase_order_lines USING(company_id=nullif(current_setting('app.company_id',true),'')::uuid) WITH CHECK(company_id=nullif(current_setting('app.company_id',true),'')::uuid);
ALTER TABLE stock_adjustment_headers ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_adjustment_headers FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS stock_adjustment_headers_company_scope ON stock_adjustment_headers;
CREATE POLICY stock_adjustment_headers_company_scope ON stock_adjustment_headers USING(company_id=nullif(current_setting('app.company_id',true),'')::uuid) WITH CHECK(company_id=nullif(current_setting('app.company_id',true),'')::uuid);
ALTER TABLE stock_adjustment_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_adjustment_lines FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS stock_adjustment_lines_company_scope ON stock_adjustment_lines;
CREATE POLICY stock_adjustment_lines_company_scope ON stock_adjustment_lines USING(company_id=nullif(current_setting('app.company_id',true),'')::uuid) WITH CHECK(company_id=nullif(current_setting('app.company_id',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON purchase_order_headers,purchase_order_lines,stock_adjustment_headers,stock_adjustment_lines TO ab_erp_app;
GRANT SELECT,INSERT,UPDATE ON stock_lots,stock_ledger TO ab_erp_app;
