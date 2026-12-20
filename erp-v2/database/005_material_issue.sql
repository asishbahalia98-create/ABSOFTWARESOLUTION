-- AB ERP v2 material issue and FIFO consumption.
-- Apply after 004_inventory.sql to a NEW development database only.
CREATE TABLE issue_headers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  issue_number varchar(60) NOT NULL,
  issue_date date NOT NULL,
  issue_to varchar(160) NOT NULL,
  purpose varchar(160),
  remarks text,
  status varchar(20) NOT NULL DEFAULT 'posted' CHECK (status IN ('posted','cancelled')),
  created_by uuid REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id,id),
  UNIQUE (company_id,issue_number)
);
CREATE INDEX idx_issue_company_date ON issue_headers(company_id,issue_date DESC);

CREATE TABLE issue_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  issue_id uuid NOT NULL,
  line_no integer NOT NULL CHECK (line_no>0),
  material_id uuid NOT NULL,
  lot_id uuid NOT NULL,
  quantity_issued numeric(18,3) NOT NULL CHECK (quantity_issued>0),
  unit_cost numeric(18,4) NOT NULL DEFAULT 0 CHECK (unit_cost>=0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id,id),
  UNIQUE(company_id,issue_id,line_no),
  FOREIGN KEY(company_id,issue_id) REFERENCES issue_headers(company_id,id) ON DELETE CASCADE,
  FOREIGN KEY(company_id,material_id) REFERENCES materials(company_id,id),
  FOREIGN KEY(company_id,lot_id) REFERENCES stock_lots(company_id,id)
);
CREATE INDEX idx_issue_lines_material ON issue_lines(company_id,material_id);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['issue_headers','issue_lines']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (company_id = nullif(current_setting(''app.company_id'', true), '''')::uuid) WITH CHECK (company_id = nullif(current_setting(''app.company_id'', true), '''')::uuid)',
      t || '_company_scope',t
    );
  END LOOP;
END $$;
