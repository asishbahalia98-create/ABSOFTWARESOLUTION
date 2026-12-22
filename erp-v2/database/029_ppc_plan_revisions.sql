-- Preserve PPC plan history while allowing safe revisions before material issue or production.
ALTER TABLE ppc_plans
 ADD COLUMN IF NOT EXISTS revision_of_plan_id uuid,
 ADD COLUMN IF NOT EXISTS revision_no integer NOT NULL DEFAULT 1 CHECK(revision_no>0);
DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ppc_plans_company_revision_fk') THEN
  ALTER TABLE ppc_plans ADD CONSTRAINT ppc_plans_company_revision_fk
   FOREIGN KEY(company_id,revision_of_plan_id) REFERENCES ppc_plans(company_id,id);
 END IF;
END $$;
ALTER TABLE ppc_plans DROP CONSTRAINT IF EXISTS ppc_plans_status_check;
ALTER TABLE ppc_plans ADD CONSTRAINT ppc_plans_status_check
 CHECK(status IN ('planned','requisitioned','partially_issued','issued','production_started','qa_pending','completed','cancelled','superseded'));
CREATE INDEX IF NOT EXISTS ppc_plans_revision_history_idx
 ON ppc_plans(company_id,(COALESCE(revision_of_plan_id,id)),revision_no DESC);
