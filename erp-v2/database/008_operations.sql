-- Commercial dispatch, customer master, daily task, quality and machine maintenance.
-- Fresh isolated ERP v2 database only; apply after 007_production_returns.sql.
CREATE TABLE customers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 customer_code varchar(40) NOT NULL,
 customer_name varchar(200) NOT NULL,
 gstin varchar(15),
 phone varchar(30),
 email varchar(254),
 address text,
 status varchar(20) NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id), UNIQUE(company_id,customer_code)
);
CREATE TABLE dispatch_headers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 dispatch_number varchar(60) NOT NULL,
 dispatch_date date NOT NULL,
 customer_id uuid NOT NULL,
 vehicle_number varchar(30),
 transporter varchar(120),
 eway_bill_number varchar(40),
 invoice_number varchar(60),
 invoice_date date,
 invoice_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK(invoice_amount>=0),
 pod_status varchar(20) NOT NULL DEFAULT 'pending' CHECK(pod_status IN ('pending','received','rejected')),
 pod_received_date date,
 pod_reference varchar(100),
 pod_remarks text,
 remarks text,
 status varchar(20) NOT NULL DEFAULT 'dispatched' CHECK(status IN ('dispatched','cancelled')),
 created_by uuid REFERENCES app_users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id), UNIQUE(company_id,dispatch_number),
 FOREIGN KEY(company_id,customer_id) REFERENCES customers(company_id,id)
);
CREATE INDEX idx_dispatch_company_date ON dispatch_headers(company_id,dispatch_date DESC);
CREATE TABLE dispatch_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL,
 dispatch_id uuid NOT NULL,
 line_no integer NOT NULL CHECK(line_no>0),
 material_id uuid NOT NULL,
 lot_id uuid NOT NULL,
 quantity_dispatched numeric(18,3) NOT NULL CHECK(quantity_dispatched>0),
 unit_price numeric(18,4) NOT NULL DEFAULT 0 CHECK(unit_price>=0),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id), UNIQUE(company_id,dispatch_id,line_no),
 FOREIGN KEY(company_id,dispatch_id) REFERENCES dispatch_headers(company_id,id) ON DELETE CASCADE,
 FOREIGN KEY(company_id,material_id) REFERENCES materials(company_id,id),
 FOREIGN KEY(company_id,lot_id) REFERENCES stock_lots(company_id,id)
);
CREATE INDEX idx_dispatch_lines_material ON dispatch_lines(company_id,material_id);
CREATE TABLE dispatch_plan_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 plan_date date NOT NULL,
 customer_id uuid NOT NULL,
 material_id uuid NOT NULL,
 planned_quantity numeric(18,3) NOT NULL CHECK(planned_quantity>0),
 reference_note varchar(200),
 created_by uuid REFERENCES app_users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id),
 FOREIGN KEY(company_id,customer_id) REFERENCES customers(company_id,id),
 FOREIGN KEY(company_id,material_id) REFERENCES materials(company_id,id)
);
CREATE INDEX idx_dispatch_plan_date ON dispatch_plan_lines(company_id,plan_date,customer_id);
CREATE TABLE daily_tasks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 task_title varchar(200) NOT NULL,
 description text,
 assigned_to uuid REFERENCES app_users(id),
 due_date date,
 priority varchar(12) NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high','urgent')),
 status varchar(16) NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','in_progress','completed','cancelled')),
 completed_at timestamptz,
 created_by uuid REFERENCES app_users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id)
);
CREATE INDEX idx_tasks_company_status ON daily_tasks(company_id,status,due_date);
CREATE TABLE quality_inspections (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 inspection_number varchar(60) NOT NULL,
 inspection_date date NOT NULL,
 material_id uuid NOT NULL,
 lot_id uuid,
 inspection_type varchar(20) NOT NULL DEFAULT 'incoming' CHECK(inspection_type IN ('incoming','in_process','final')),
 sample_quantity numeric(18,3) NOT NULL DEFAULT 1 CHECK(sample_quantity>0),
 accepted_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(accepted_quantity>=0),
 rejected_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(rejected_quantity>=0),
 result varchar(12) NOT NULL CHECK(result IN ('pass','fail','conditional')),
 inspector_name varchar(120),
 remarks text,
 created_by uuid REFERENCES app_users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id), UNIQUE(company_id,inspection_number),
 FOREIGN KEY(company_id,material_id) REFERENCES materials(company_id,id),
 FOREIGN KEY(company_id,lot_id) REFERENCES stock_lots(company_id,id),
 CHECK(accepted_quantity+rejected_quantity<=sample_quantity+0.0005)
);
CREATE TABLE machines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 machine_code varchar(50) NOT NULL,
 machine_name varchar(150) NOT NULL,
 machine_type varchar(80),
 location varchar(120),
 status varchar(20) NOT NULL DEFAULT 'running' CHECK(status IN ('running','idle','maintenance','inactive')),
 last_service_date date,
 next_service_date date,
 remarks text,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id), UNIQUE(company_id,machine_code)
);
CREATE TABLE machine_maintenance (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL,
 machine_id uuid NOT NULL,
 maintenance_date date NOT NULL,
 maintenance_type varchar(40) NOT NULL,
 description text,
 cost numeric(18,2) NOT NULL DEFAULT 0 CHECK(cost>=0),
 next_due_date date,
 performed_by varchar(120),
 created_by uuid REFERENCES app_users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id),
 FOREIGN KEY(company_id,machine_id) REFERENCES machines(company_id,id)
);
CREATE INDEX idx_machine_maintenance_date ON machine_maintenance(company_id,maintenance_date DESC);
ALTER TABLE stock_ledger DROP CONSTRAINT stock_ledger_transaction_type_check;
ALTER TABLE stock_ledger ADD CONSTRAINT stock_ledger_transaction_type_check
 CHECK(transaction_type IN ('grn_inward','material_issue','production_return','production_output','dispatch_out','dispatch_return','adjustment_in','adjustment_out'));
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['customers','dispatch_headers','dispatch_lines','dispatch_plan_lines','daily_tasks','quality_inspections','machines','machine_maintenance']
 LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY %I ON %I USING (company_id = nullif(current_setting(''app.company_id'', true), '''')::uuid) WITH CHECK (company_id = nullif(current_setting(''app.company_id'', true), '''')::uuid)',t||'_company_scope',t);
 END LOOP;
END $$;
