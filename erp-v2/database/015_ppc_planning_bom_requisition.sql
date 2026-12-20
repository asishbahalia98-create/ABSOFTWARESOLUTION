ALTER TABLE production_return_headers ADD COLUMN IF NOT EXISTS machine_id uuid;
DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='production_return_headers_company_machine_fk') THEN
  ALTER TABLE production_return_headers ADD CONSTRAINT production_return_headers_company_machine_fk
   FOREIGN KEY(company_id,machine_id) REFERENCES machines(company_id,id);
 END IF;
END $$;

-- Existing installations also receive the RLS-safe warehouse bootstrap function.
CREATE OR REPLACE FUNCTION create_default_warehouse_locations()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 INSERT INTO warehouse_locations(company_id,location_code,location_name,location_type)
 VALUES (NEW.id,'RM-WH','Raw Material Warehouse','raw_material'),
        (NEW.id,'FG-WH','Finished Goods Warehouse','finished_goods')
 ON CONFLICT(company_id,location_code) DO NOTHING;
 RETURN NEW;
END;
$$;

-- PPC: BOM, multi-part production planning, combined store requisitions and QA-gated production output.
INSERT INTO modules(module_code,module_name) VALUES ('ppc','PPC · Production Planning & Control')
ON CONFLICT (module_code) DO NOTHING;

CREATE TABLE ppc_boms (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 part_id uuid NOT NULL,
 short_weight numeric(18,6) NOT NULL CHECK(short_weight>0),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 status varchar(12) NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
 remarks text,
 created_by uuid REFERENCES app_users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id),
 UNIQUE(company_id,part_id,revision),
 FOREIGN KEY(company_id,part_id) REFERENCES materials(company_id,id)
);
CREATE UNIQUE INDEX ppc_one_active_bom_per_part ON ppc_boms(company_id,part_id) WHERE status='active';

CREATE TABLE ppc_bom_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL,
 bom_id uuid NOT NULL,
 line_no integer NOT NULL CHECK(line_no>0),
 material_id uuid NOT NULL,
 quantity_per_piece numeric(18,6) NOT NULL CHECK(quantity_per_piece>0),
 scrap_percent numeric(8,3) NOT NULL DEFAULT 0 CHECK(scrap_percent>=0 AND scrap_percent<=100),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id),
 UNIQUE(company_id,bom_id,line_no),
 FOREIGN KEY(company_id,bom_id) REFERENCES ppc_boms(company_id,id) ON DELETE CASCADE,
 FOREIGN KEY(company_id,material_id) REFERENCES materials(company_id,id)
);

CREATE TABLE ppc_plans (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 plan_number varchar(60) NOT NULL,
 plan_date date NOT NULL,
 status varchar(24) NOT NULL DEFAULT 'planned' CHECK(status IN ('planned','requisitioned','partially_issued','issued','production_started','qa_pending','completed','cancelled')),
 remarks text,
 created_by uuid REFERENCES app_users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id),
 UNIQUE(company_id,plan_number)
);
CREATE TABLE ppc_plan_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL,
 plan_id uuid NOT NULL,
 line_no integer NOT NULL CHECK(line_no>0),
 part_id uuid NOT NULL,
 bom_id uuid NOT NULL,
 planned_quantity numeric(18,3) NOT NULL CHECK(planned_quantity>0),
 produced_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(produced_quantity>=0),
 rejected_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(rejected_quantity>=0),
 ok_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(ok_quantity>=0),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id),
 UNIQUE(company_id,plan_id,line_no),
 FOREIGN KEY(company_id,plan_id) REFERENCES ppc_plans(company_id,id) ON DELETE CASCADE,
 FOREIGN KEY(company_id,part_id) REFERENCES materials(company_id,id),
 FOREIGN KEY(company_id,bom_id) REFERENCES ppc_boms(company_id,id),
 CHECK(rejected_quantity+ok_quantity<=produced_quantity+0.0005)
);
CREATE TABLE ppc_plan_materials (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL,
 plan_id uuid NOT NULL,
 material_id uuid NOT NULL,
 required_quantity numeric(18,3) NOT NULL CHECK(required_quantity>0),
 issued_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(issued_quantity>=0),
 UNIQUE(company_id,id),
 UNIQUE(company_id,plan_id,material_id),
 FOREIGN KEY(company_id,plan_id) REFERENCES ppc_plans(company_id,id) ON DELETE CASCADE,
 FOREIGN KEY(company_id,material_id) REFERENCES materials(company_id,id)
);

CREATE TABLE ppc_requisitions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 requisition_number varchar(60) NOT NULL,
 plan_id uuid NOT NULL,
 status varchar(24) NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','partially_issued','issued','cancelled')),
 created_by uuid REFERENCES app_users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id),
 UNIQUE(company_id,requisition_number),
 UNIQUE(company_id,plan_id),
 FOREIGN KEY(company_id,plan_id) REFERENCES ppc_plans(company_id,id)
);
CREATE TABLE ppc_requisition_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL,
 requisition_id uuid NOT NULL,
 material_id uuid NOT NULL,
 required_quantity numeric(18,3) NOT NULL CHECK(required_quantity>0),
 issued_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(issued_quantity>=0),
 UNIQUE(company_id,id),
 UNIQUE(company_id,requisition_id,material_id),
 FOREIGN KEY(company_id,requisition_id) REFERENCES ppc_requisitions(company_id,id) ON DELETE CASCADE,
 FOREIGN KEY(company_id,material_id) REFERENCES materials(company_id,id)
);
CREATE TABLE ppc_requisition_issues (
 company_id uuid NOT NULL,
 requisition_id uuid NOT NULL,
 issue_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(company_id,requisition_id,issue_id),
 FOREIGN KEY(company_id,requisition_id) REFERENCES ppc_requisitions(company_id,id) ON DELETE CASCADE,
 FOREIGN KEY(company_id,issue_id) REFERENCES issue_headers(company_id,id)
);

ALTER TABLE production_orders ADD COLUMN ppc_plan_id uuid;
ALTER TABLE production_orders ADD CONSTRAINT production_orders_ppc_plan_fk
 FOREIGN KEY(company_id,ppc_plan_id) REFERENCES ppc_plans(company_id,id);
ALTER TABLE production_orders DROP CONSTRAINT IF EXISTS production_orders_status_check;
ALTER TABLE production_orders ADD CONSTRAINT production_orders_status_check
 CHECK(status IN ('posted','cancelled','qa_pending','qa_reviewed'));
ALTER TABLE production_outputs
 ADD COLUMN ppc_plan_line_id uuid,
 ADD COLUMN planned_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(planned_quantity>=0),
 ADD COLUMN actual_produced_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(actual_produced_quantity>=0),
 ADD COLUMN rejected_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(rejected_quantity>=0),
 ADD COLUMN ok_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(ok_quantity>=0);
ALTER TABLE production_outputs ADD CONSTRAINT production_outputs_ppc_plan_line_fk
 FOREIGN KEY(company_id,ppc_plan_line_id) REFERENCES ppc_plan_lines(company_id,id);
ALTER TABLE production_outputs ADD CONSTRAINT production_outputs_ppc_qty_check
 CHECK(rejected_quantity+ok_quantity<=actual_produced_quantity+0.0005);

DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['ppc_boms','ppc_bom_lines','ppc_plans','ppc_plan_lines','ppc_plan_materials','ppc_requisitions','ppc_requisition_lines','ppc_requisition_issues']
 LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY %I ON %I USING (company_id=nullif(current_setting(''app.company_id'',true),'''')::uuid) WITH CHECK (company_id=nullif(current_setting(''app.company_id'',true),'''')::uuid)',t||'_company_scope',t);
 END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE,DELETE ON ppc_boms,ppc_bom_lines,ppc_plans,ppc_plan_lines,ppc_plan_materials,ppc_requisitions,ppc_requisition_lines,ppc_requisition_issues TO ab_erp_app;
