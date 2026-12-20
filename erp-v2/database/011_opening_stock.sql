-- Opening stock support for AB ERP V2.
-- Apply to the ERP V2 Neon branch before using the Opening Stock form.
CREATE TABLE opening_stock_headers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  reference_no varchar(60) NOT NULL,
  stock_date date NOT NULL,
  remarks text,
  status varchar(20) NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','cancelled')),
  created_by uuid REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id,id),
  UNIQUE(company_id,reference_no)
);
CREATE TABLE opening_stock_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  opening_stock_id uuid NOT NULL,
  line_no integer NOT NULL CHECK(line_no>0),
  material_id uuid NOT NULL,
  lot_number varchar(80) NOT NULL,
  quantity numeric(18,3) NOT NULL CHECK(quantity>0),
  unit_cost numeric(18,4) NOT NULL DEFAULT 0 CHECK(unit_cost>=0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id,id),
  UNIQUE(company_id,opening_stock_id,line_no),
  FOREIGN KEY(company_id,opening_stock_id) REFERENCES opening_stock_headers(company_id,id) ON DELETE CASCADE,
  FOREIGN KEY(company_id,material_id) REFERENCES materials(company_id,id)
);
ALTER TABLE stock_lots ADD COLUMN opening_stock_line_id uuid;
ALTER TABLE stock_lots ADD CONSTRAINT stock_lots_opening_stock_line_fk
  FOREIGN KEY(company_id,opening_stock_line_id) REFERENCES opening_stock_lines(company_id,id);
ALTER TABLE stock_lots DROP CONSTRAINT stock_lots_source_check;
ALTER TABLE stock_lots ADD CONSTRAINT stock_lots_source_check CHECK (
  ((grn_line_id IS NOT NULL)::int + (production_output_line_id IS NOT NULL)::int + (opening_stock_line_id IS NOT NULL)::int)=1
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['opening_stock_headers','opening_stock_lines']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (company_id=nullif(current_setting(''app.company_id'',true),'''')::uuid) WITH CHECK (company_id=nullif(current_setting(''app.company_id'',true),'''')::uuid)',
      t||'_company_scope',t
    );
  END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE,DELETE ON opening_stock_headers,opening_stock_lines TO ab_erp_app;
