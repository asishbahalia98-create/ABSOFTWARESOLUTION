-- Production delay and machine downtime monitoring.
CREATE TABLE production_delay_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  machine_id uuid NOT NULL,
  delay_date date NOT NULL,
  planned_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(planned_quantity>=0),
  actual_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(actual_quantity>=0),
  reason varchar(500) NOT NULL,
  remarks text,
  status varchar(16) NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved','cancelled')),
  resolved_at timestamptz,
  created_by uuid REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id,id),
  FOREIGN KEY(company_id,machine_id) REFERENCES machines(company_id,id)
);
CREATE INDEX production_delay_events_company_status_idx ON production_delay_events(company_id,status,delay_date DESC);

CREATE TABLE machine_downtime_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  machine_id uuid NOT NULL,
  started_at timestamptz NOT NULL,
  ended_at timestamptz,
  reason varchar(500) NOT NULL,
  remarks text,
  status varchar(16) NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed','cancelled')),
  created_by uuid REFERENCES app_users(id),
  closed_by uuid REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(ended_at IS NULL OR ended_at>=started_at),
  UNIQUE(company_id,id),
  FOREIGN KEY(company_id,machine_id) REFERENCES machines(company_id,id)
);
CREATE INDEX machine_downtime_events_company_status_idx ON machine_downtime_events(company_id,status,started_at DESC);

DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['production_delay_events','machine_downtime_events'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY %I ON %I USING (company_id=nullif(current_setting(''app.company_id'',true),'''')::uuid) WITH CHECK (company_id=nullif(current_setting(''app.company_id'',true),'''')::uuid)',t||'_company_scope',t);
 END LOOP;
END $$;
GRANT SELECT,INSERT,UPDATE,DELETE ON production_delay_events,machine_downtime_events TO ab_erp_app;
