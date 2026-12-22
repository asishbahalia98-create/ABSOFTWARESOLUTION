-- Persist transaction payloads so approved manufacturing actions can be executed exactly once.
ALTER TABLE approval_requests
  ADD COLUMN IF NOT EXISTS payload jsonb,
  ADD COLUMN IF NOT EXISTS action_path text,
  ADD COLUMN IF NOT EXISTS action_method varchar(8),
  ADD COLUMN IF NOT EXISTS execution_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS executed_at timestamptz,
  ADD COLUMN IF NOT EXISTS executed_by uuid REFERENCES app_users(id);

CREATE INDEX IF NOT EXISTS idx_approval_company_execution
  ON approval_requests(company_id,status,executed_at,requested_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  notification_type varchar(60) NOT NULL,
  title varchar(180) NOT NULL,
  message text NOT NULL,
  entity_type varchar(80),
  entity_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE(company_id,user_id,notification_type,entity_type,entity_id)
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON notifications(company_id,user_id,created_at DESC) WHERE read_at IS NULL;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notifications_company_scope ON notifications;
CREATE POLICY notifications_company_scope ON notifications
  USING(company_id=nullif(current_setting('app.company_id',true),'')::uuid)
  WITH CHECK(company_id=nullif(current_setting('app.company_id',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON notifications TO ab_erp_app;
