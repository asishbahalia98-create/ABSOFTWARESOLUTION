-- Approval inbox and immutable company-scoped activity history.
CREATE TABLE IF NOT EXISTS approval_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 approval_type varchar(40) NOT NULL CHECK (approval_type IN ('material_purchase','stock_adjustment','material_issue','production_return','qa_rejection','dispatch','user_creation')),
 module_code varchar(60) NOT NULL,
 required_role_code varchar(60) NOT NULL,
 entity_type varchar(80) NOT NULL,
 entity_id uuid,
 reference_no varchar(80) NOT NULL,
 summary text NOT NULL,
 status varchar(20) NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','cancelled')),
 requested_by uuid NOT NULL REFERENCES app_users(id),
 requested_at timestamptz NOT NULL DEFAULT now(),
 decided_by uuid REFERENCES app_users(id),
 decided_at timestamptz,
 decision_note text,
 UNIQUE(company_id,id)
);
CREATE INDEX IF NOT EXISTS idx_approval_company_status_time ON approval_requests(company_id,status,requested_at DESC);
ALTER TABLE approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE approval_requests FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS approval_requests_company_scope ON approval_requests;
CREATE POLICY approval_requests_company_scope ON approval_requests
 USING(company_id=nullif(current_setting('app.company_id',true),'')::uuid)
 WITH CHECK(company_id=nullif(current_setting('app.company_id',true),'')::uuid);

-- Audit rows are append-only from the application role. RLS keeps companies isolated.
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_events_scope ON audit_events;
CREATE POLICY audit_events_company_scope ON audit_events
 USING(company_id=nullif(current_setting('app.company_id',true),'')::uuid)
 WITH CHECK(company_id=nullif(current_setting('app.company_id',true),'')::uuid);
REVOKE UPDATE, DELETE ON audit_events FROM ab_erp_app;
GRANT SELECT, INSERT ON audit_events TO ab_erp_app;
GRANT SELECT, INSERT, UPDATE ON approval_requests TO ab_erp_app;

INSERT INTO modules(module_code,module_name) VALUES ('approvals','Approvals & Activity') ON CONFLICT(module_code) DO NOTHING;
