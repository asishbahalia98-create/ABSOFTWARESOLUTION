-- Formal, auditable workflows for QA rework and scrap disposal.
ALTER TABLE qa_work_items DROP CONSTRAINT IF EXISTS qa_work_items_source_type_check;
CREATE UNIQUE INDEX IF NOT EXISTS qa_work_items_company_id_id_key ON qa_work_items(company_id,id);
ALTER TABLE qa_work_items ADD CONSTRAINT qa_work_items_source_type_check
 CHECK(source_type IN ('grn_incoming','production_fg','production_return','qa_rework'));

CREATE TABLE qa_disposition_actions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 action_number varchar(60) NOT NULL,
 qa_work_item_id uuid NOT NULL,
 action_type varchar(20) NOT NULL CHECK(action_type IN ('rework','scrap_disposal')),
 quantity numeric(18,3) NOT NULL CHECK(quantity>0),
 machine_id uuid,
 planned_date date,
 disposal_method varchar(40),
 disposal_reference varchar(100),
 reason text NOT NULL,
 status varchar(20) NOT NULL DEFAULT 'approved'
   CHECK(status IN ('approved','awaiting_qa','completed','disposed','cancelled')),
 reinspection_work_item_id uuid,
 created_by uuid REFERENCES app_users(id),
 completed_by uuid REFERENCES app_users(id),
 completed_at timestamptz,
 disposed_by uuid REFERENCES app_users(id),
 disposed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id),
 UNIQUE(company_id,action_number),
 FOREIGN KEY(company_id,qa_work_item_id) REFERENCES qa_work_items(company_id,id),
 FOREIGN KEY(company_id,machine_id) REFERENCES machines(company_id,id),
 FOREIGN KEY(company_id,reinspection_work_item_id) REFERENCES qa_work_items(company_id,id),
 CHECK((action_type='rework' AND machine_id IS NOT NULL AND planned_date IS NOT NULL AND disposal_method IS NULL)
    OR (action_type='scrap_disposal' AND machine_id IS NULL AND planned_date IS NULL AND disposal_method IS NOT NULL))
);
CREATE INDEX qa_disposition_actions_queue_idx
 ON qa_disposition_actions(company_id,action_type,status,created_at DESC);
ALTER TABLE qa_disposition_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE qa_disposition_actions FORCE ROW LEVEL SECURITY;
CREATE POLICY qa_disposition_actions_company_scope ON qa_disposition_actions
 USING(company_id=nullif(current_setting('app.company_id',true),'')::uuid)
 WITH CHECK(company_id=nullif(current_setting('app.company_id',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE,DELETE ON qa_disposition_actions TO ab_erp_app;
