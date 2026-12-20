-- Finished Goods part/customer mapping and customer-wise monthly schedules.
-- Uses the existing materials + stock_lots + stock_ledger inventory engine.
ALTER TABLE materials ADD COLUMN customer_id uuid;
ALTER TABLE materials ADD CONSTRAINT materials_customer_company_fk
  FOREIGN KEY (company_id, customer_id) REFERENCES customers(company_id, id);
CREATE INDEX idx_materials_fg_customer
  ON materials(company_id, customer_id, material_code)
  WHERE category='finished_good';

CREATE TABLE fg_monthly_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  material_id uuid NOT NULL,
  schedule_month date NOT NULL CHECK (EXTRACT(DAY FROM schedule_month)=1),
  scheduled_quantity numeric(18,3) NOT NULL CHECK (scheduled_quantity >= 0),
  remarks text,
  created_by uuid REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id,id),
  UNIQUE(company_id,material_id,schedule_month),
  FOREIGN KEY(company_id,material_id) REFERENCES materials(company_id,id) ON DELETE CASCADE
);
CREATE INDEX idx_fg_schedule_company_month ON fg_monthly_schedules(company_id,schedule_month DESC);
ALTER TABLE fg_monthly_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE fg_monthly_schedules FORCE ROW LEVEL SECURITY;
CREATE POLICY fg_monthly_schedules_company_scope ON fg_monthly_schedules
  USING (company_id=nullif(current_setting('app.company_id',true),'')::uuid)
  WITH CHECK (company_id=nullif(current_setting('app.company_id',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE,DELETE ON fg_monthly_schedules TO ab_erp_app;
