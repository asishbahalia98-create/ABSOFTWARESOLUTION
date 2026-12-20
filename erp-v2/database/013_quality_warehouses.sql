-- QA work queues and destination warehouse master.
-- Apply after 012_issue_machine_return_link.sql.
ALTER TABLE stock_lots
  ADD COLUMN qa_status varchar(20) NOT NULL DEFAULT 'approved'
    CHECK (qa_status IN ('pending','approved','rejected')),
  ADD COLUMN location_code varchar(40);

CREATE TABLE warehouse_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  location_code varchar(40) NOT NULL,
  location_name varchar(120) NOT NULL,
  location_type varchar(30) NOT NULL DEFAULT 'general',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id,id),
  UNIQUE(company_id,location_code)
);

CREATE TABLE qa_work_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  source_type varchar(30) NOT NULL CHECK(source_type IN ('grn_incoming','production_fg','production_return')),
  source_id uuid NOT NULL,
  source_line_id uuid NOT NULL,
  material_id uuid NOT NULL,
  lot_id uuid NOT NULL,
  quantity numeric(18,3) NOT NULL CHECK(quantity>0),
  accepted_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(accepted_quantity>=0),
  rejected_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(rejected_quantity>=0),
  status varchar(20) NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','partial')),
  target_location_code varchar(40),
  store_received boolean NOT NULL DEFAULT false,
  store_received_by uuid REFERENCES app_users(id),
  store_received_at timestamptz,
  remarks text,
  created_by uuid REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id,id),
  UNIQUE(company_id,source_type,source_line_id),
  FOREIGN KEY(company_id,material_id) REFERENCES materials(company_id,id),
  FOREIGN KEY(company_id,lot_id) REFERENCES stock_lots(company_id,id),
  CHECK(accepted_quantity+rejected_quantity<=quantity+0.0005)
);
CREATE INDEX idx_qa_work_queue ON qa_work_items(company_id,status,created_at);
CREATE INDEX idx_qa_work_source ON qa_work_items(company_id,source_type,source_id);

ALTER TABLE quality_inspections
  ADD COLUMN qa_work_item_id uuid;
ALTER TABLE quality_inspections
  ADD CONSTRAINT quality_inspections_qa_work_item_fk
  FOREIGN KEY(company_id,qa_work_item_id) REFERENCES qa_work_items(company_id,id);

-- Default destinations make warehouse selection available immediately for each company.
CREATE OR REPLACE FUNCTION create_default_warehouse_locations()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO warehouse_locations(company_id,location_code,location_name,location_type)
  VALUES
    (NEW.id,'RM-WH','Raw Material Warehouse','raw_material'),
    (NEW.id,'FG-WH','Finished Goods Warehouse','finished_goods')
  ON CONFLICT(company_id,location_code) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER companies_default_warehouses
AFTER INSERT ON companies
FOR EACH ROW EXECUTE FUNCTION create_default_warehouse_locations();

INSERT INTO warehouse_locations(company_id,location_code,location_name,location_type)
SELECT c.id,v.location_code,v.location_name,v.location_type
FROM companies c
CROSS JOIN (VALUES
  ('RM-WH','Raw Material Warehouse','raw_material'),
  ('FG-WH','Finished Goods Warehouse','finished_goods')
) AS v(location_code,location_name,location_type)
ON CONFLICT(company_id,location_code) DO NOTHING;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['warehouse_locations','qa_work_items']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (company_id = nullif(current_setting(''app.company_id'', true), '''')::uuid) WITH CHECK (company_id = nullif(current_setting(''app.company_id'', true), '''')::uuid)',
      t || '_company_scope',t
    );
  END LOOP;
END $$;
