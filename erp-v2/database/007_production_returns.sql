-- Production returns: put unused RM back into its original FIFO lot.
-- Apply after 006_production.sql to a fresh isolated ERP v2 database.
CREATE TABLE production_return_headers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 return_number varchar(60) NOT NULL,
 return_date date NOT NULL,
 production_id uuid NOT NULL,
 remarks text,
 status varchar(20) NOT NULL DEFAULT 'posted' CHECK(status IN ('posted','cancelled')),
 created_by uuid REFERENCES app_users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id),
 UNIQUE(company_id,return_number),
 FOREIGN KEY(company_id,production_id) REFERENCES production_orders(company_id,id)
);
CREATE INDEX idx_production_returns_date ON production_return_headers(company_id,return_date DESC);
CREATE TABLE production_return_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL,
 return_id uuid NOT NULL,
 production_id uuid NOT NULL,
 consumption_id uuid NOT NULL,
 material_id uuid NOT NULL,
 lot_id uuid NOT NULL,
 quantity_returned numeric(18,3) NOT NULL CHECK(quantity_returned>0),
 unit_cost numeric(18,4) NOT NULL DEFAULT 0 CHECK(unit_cost>=0),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id),
 UNIQUE(company_id,return_id,consumption_id),
 FOREIGN KEY(company_id,return_id) REFERENCES production_return_headers(company_id,id) ON DELETE CASCADE,
 FOREIGN KEY(company_id,production_id) REFERENCES production_orders(company_id,id),
 FOREIGN KEY(company_id,consumption_id) REFERENCES production_consumptions(company_id,id),
 FOREIGN KEY(company_id,material_id) REFERENCES materials(company_id,id),
 FOREIGN KEY(company_id,lot_id) REFERENCES stock_lots(company_id,id)
);
CREATE INDEX idx_production_return_consumption ON production_return_lines(company_id,consumption_id);
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['production_return_headers','production_return_lines']
 LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY %I ON %I USING (company_id = nullif(current_setting(''app.company_id'', true), '''')::uuid) WITH CHECK (company_id = nullif(current_setting(''app.company_id'', true), '''')::uuid)',t||'_company_scope',t);
 END LOOP;
END $$;
