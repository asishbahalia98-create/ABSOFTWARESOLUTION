-- AB ERP v2 inventory foundation.
-- Apply after 001_core.sql, 002_auth_rbac.sql and 003_membership_rls_adjustment.sql
-- to a NEW development database only. This migration is not auto-executed.
CREATE TABLE suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  supplier_code varchar(40) NOT NULL,
  supplier_name varchar(200) NOT NULL,
  gstin varchar(15),
  phone varchar(30),
  email varchar(254),
  address text,
  status varchar(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, supplier_code)
);

CREATE TABLE materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  material_code varchar(60) NOT NULL,
  material_name varchar(200) NOT NULL,
  category varchar(40) NOT NULL CHECK (category IN ('raw_material','bought_out','finished_good','packing','consumable')),
  unit varchar(20) NOT NULL,
  minimum_stock numeric(18,3) NOT NULL DEFAULT 0 CHECK (minimum_stock >= 0),
  maximum_stock numeric(18,3) CHECK (maximum_stock IS NULL OR maximum_stock >= minimum_stock),
  reorder_level numeric(18,3) NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
  status varchar(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, material_code)
);
CREATE INDEX idx_materials_company_name ON materials(company_id, material_name);

CREATE TABLE grn_headers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  grn_number varchar(60) NOT NULL,
  grn_date date NOT NULL,
  supplier_id uuid NOT NULL,
  supplier_invoice_no varchar(80),
  supplier_invoice_date date,
  remarks text,
  status varchar(20) NOT NULL DEFAULT 'posted' CHECK (status IN ('draft','posted','cancelled')),
  created_by uuid REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, grn_number),
  FOREIGN KEY (company_id, supplier_id) REFERENCES suppliers(company_id, id)
);
CREATE INDEX idx_grn_company_date ON grn_headers(company_id, grn_date DESC);

CREATE TABLE grn_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  grn_id uuid NOT NULL,
  line_no integer NOT NULL CHECK (line_no > 0),
  material_id uuid NOT NULL,
  lot_number varchar(80) NOT NULL,
  quantity_received numeric(18,3) NOT NULL CHECK (quantity_received > 0),
  unit_cost numeric(18,4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, grn_id, line_no),
  FOREIGN KEY (company_id, grn_id) REFERENCES grn_headers(company_id, id) ON DELETE CASCADE,
  FOREIGN KEY (company_id, material_id) REFERENCES materials(company_id, id)
);
CREATE INDEX idx_grn_lines_material ON grn_lines(company_id, material_id);

CREATE TABLE stock_lots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  material_id uuid NOT NULL,
  grn_line_id uuid NOT NULL,
  lot_number varchar(80) NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  quantity_received numeric(18,3) NOT NULL CHECK (quantity_received > 0),
  quantity_remaining numeric(18,3) NOT NULL CHECK (quantity_remaining >= 0 AND quantity_remaining <= quantity_received),
  unit_cost numeric(18,4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  FOREIGN KEY (company_id, material_id) REFERENCES materials(company_id, id),
  FOREIGN KEY (company_id, grn_line_id) REFERENCES grn_lines(company_id, id)
);
CREATE INDEX idx_stock_lots_fifo ON stock_lots(company_id, material_id, received_at, id)
  WHERE quantity_remaining > 0;

CREATE TABLE stock_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  material_id uuid NOT NULL,
  lot_id uuid NOT NULL,
  transaction_type varchar(30) NOT NULL CHECK (transaction_type IN ('grn_inward','material_issue','production_return','dispatch_return','adjustment_in','adjustment_out')),
  reference_type varchar(40) NOT NULL,
  reference_id uuid NOT NULL,
  quantity_in numeric(18,3) NOT NULL DEFAULT 0 CHECK (quantity_in >= 0),
  quantity_out numeric(18,3) NOT NULL DEFAULT 0 CHECK (quantity_out >= 0),
  unit_cost numeric(18,4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES app_users(id),
  CHECK (quantity_in > 0 OR quantity_out > 0),
  FOREIGN KEY (company_id, material_id) REFERENCES materials(company_id, id),
  FOREIGN KEY (company_id, lot_id) REFERENCES stock_lots(company_id, id)
);
CREATE INDEX idx_stock_ledger_company_material_time
  ON stock_ledger(company_id, material_id, occurred_at, id);

-- RLS is enforced on every company-owned inventory table. API handlers must set
-- app.company_id transaction-locally on the same checked-out connection.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['suppliers','materials','grn_headers','grn_lines','stock_lots','stock_ledger']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (company_id = nullif(current_setting(''app.company_id'', true), '''')::uuid) WITH CHECK (company_id = nullif(current_setting(''app.company_id'', true), '''')::uuid)',
      t || '_company_scope', t
    );
  END LOOP;
END $$;
