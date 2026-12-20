-- Production entry, RM consumption and finished-goods lot receipt.
-- Apply only to a fresh isolated ERP v2 development database after 005_material_issue.sql.
CREATE TABLE production_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  production_number varchar(60) NOT NULL,
  production_date date NOT NULL,
  shift varchar(30),
  machine_name varchar(100),
  supervisor_name varchar(120),
  remarks text,
  status varchar(20) NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','cancelled')),
  created_by uuid REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id,id),
  UNIQUE(company_id,production_number)
);
CREATE INDEX idx_production_company_date ON production_orders(company_id,production_date DESC);

CREATE TABLE production_consumptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  production_id uuid NOT NULL,
  line_no integer NOT NULL CHECK (line_no>0),
  material_id uuid NOT NULL,
  lot_id uuid NOT NULL,
  quantity_consumed numeric(18,3) NOT NULL CHECK (quantity_consumed>0),
  unit_cost numeric(18,4) NOT NULL DEFAULT 0 CHECK (unit_cost>=0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id,id),
  UNIQUE(company_id,production_id,line_no),
  FOREIGN KEY(company_id,production_id) REFERENCES production_orders(company_id,id) ON DELETE CASCADE,
  FOREIGN KEY(company_id,material_id) REFERENCES materials(company_id,id),
  FOREIGN KEY(company_id,lot_id) REFERENCES stock_lots(company_id,id)
);
CREATE INDEX idx_prod_consumption_material ON production_consumptions(company_id,material_id);

CREATE TABLE production_outputs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  production_id uuid NOT NULL,
  line_no integer NOT NULL CHECK (line_no>0),
  material_id uuid NOT NULL,
  lot_number varchar(80) NOT NULL,
  quantity_produced numeric(18,3) NOT NULL CHECK (quantity_produced>0),
  unit_cost numeric(18,4) NOT NULL DEFAULT 0 CHECK (unit_cost>=0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id,id),
  UNIQUE(company_id,production_id,line_no),
  UNIQUE(company_id,material_id,lot_number),
  FOREIGN KEY(company_id,production_id) REFERENCES production_orders(company_id,id) ON DELETE CASCADE,
  FOREIGN KEY(company_id,material_id) REFERENCES materials(company_id,id)
);
CREATE INDEX idx_prod_output_material ON production_outputs(company_id,material_id);

ALTER TABLE stock_lots ALTER COLUMN grn_line_id DROP NOT NULL;
ALTER TABLE stock_lots ADD COLUMN production_output_line_id uuid;
ALTER TABLE stock_lots ADD CONSTRAINT stock_lots_production_output_fk
  FOREIGN KEY(company_id,production_output_line_id) REFERENCES production_outputs(company_id,id);
ALTER TABLE stock_lots ADD CONSTRAINT stock_lots_source_check
  CHECK ((grn_line_id IS NOT NULL)::integer + (production_output_line_id IS NOT NULL)::integer = 1);
ALTER TABLE stock_ledger DROP CONSTRAINT stock_ledger_transaction_type_check;
ALTER TABLE stock_ledger ADD CONSTRAINT stock_ledger_transaction_type_check
  CHECK (transaction_type IN ('grn_inward','material_issue','production_return','production_output','dispatch_return','adjustment_in','adjustment_out'));

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['production_orders','production_consumptions','production_outputs']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (company_id = nullif(current_setting(''app.company_id'', true), '''')::uuid) WITH CHECK (company_id = nullif(current_setting(''app.company_id'', true), '''')::uuid)',
      t || '_company_scope',t
    );
  END LOOP;
END $$;
