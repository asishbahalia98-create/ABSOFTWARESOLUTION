-- Machine downtime event log with open/close lifecycle.
CREATE TABLE IF NOT EXISTS machine_downtime_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL,
 machine_id uuid NOT NULL,
 downtime_number varchar(60) NOT NULL,
 downtime_category varchar(24) NOT NULL CHECK(downtime_category IN ('breakdown','maintenance','power','material_shortage','changeover','other')),
 reason text NOT NULL,
 started_at timestamptz NOT NULL DEFAULT now(),
 ended_at timestamptz,
 duration_minutes numeric(14,2) GENERATED ALWAYS AS (
   CASE WHEN ended_at IS NULL THEN NULL ELSE GREATEST(0,EXTRACT(EPOCH FROM (ended_at-started_at))/60)::numeric(14,2) END
 ) STORED,
 previous_machine_status varchar(20) NOT NULL DEFAULT 'running' CHECK(previous_machine_status IN ('running','idle')),
 status varchar(12) NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
 notes text,
 logged_by uuid REFERENCES app_users(id),
 resolved_by uuid REFERENCES app_users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id),
 UNIQUE(company_id,downtime_number),
 FOREIGN KEY(company_id,machine_id) REFERENCES machines(company_id,id),
 CHECK((status='open' AND ended_at IS NULL) OR (status='closed' AND ended_at IS NOT NULL AND ended_at>=started_at))
);
CREATE UNIQUE INDEX IF NOT EXISTS machine_downtime_one_open_per_machine
 ON machine_downtime_events(company_id,machine_id) WHERE status='open';
CREATE INDEX IF NOT EXISTS machine_downtime_company_status_idx
 ON machine_downtime_events(company_id,status,started_at DESC);
ALTER TABLE machine_downtime_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE machine_downtime_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS machine_downtime_events_company_scope ON machine_downtime_events;
CREATE POLICY machine_downtime_events_company_scope ON machine_downtime_events
 USING(company_id=nullif(current_setting('app.company_id',true),'')::uuid)
 WITH CHECK(company_id=nullif(current_setting('app.company_id',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON machine_downtime_events TO ab_erp_app;
