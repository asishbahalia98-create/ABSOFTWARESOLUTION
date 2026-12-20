-- Link material issues to machines and production returns to exact issued FIFO lines.
-- Existing production-based returns remain valid; all new columns are nullable for legacy rows.
ALTER TABLE issue_headers ADD COLUMN machine_id uuid;
ALTER TABLE issue_headers
  ADD CONSTRAINT issue_headers_company_machine_fk
  FOREIGN KEY (company_id,machine_id) REFERENCES machines(company_id,id);

ALTER TABLE production_return_headers ADD COLUMN IF NOT EXISTS machine_id uuid;
DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='production_return_headers_company_machine_fk') THEN
  ALTER TABLE production_return_headers ADD CONSTRAINT production_return_headers_company_machine_fk
   FOREIGN KEY(company_id,machine_id) REFERENCES machines(company_id,id);
 END IF;
END $$;

ALTER TABLE production_return_headers
  ALTER COLUMN production_id DROP NOT NULL;
ALTER TABLE production_return_headers DROP CONSTRAINT production_return_headers_status_check;
ALTER TABLE production_return_headers ADD CONSTRAINT production_return_headers_status_check CHECK (status IN ('pending_store','posted','cancelled'));
ALTER TABLE production_return_headers ADD COLUMN issue_id uuid;
ALTER TABLE production_return_headers
  ADD CONSTRAINT production_return_headers_company_issue_fk
  FOREIGN KEY (company_id,issue_id) REFERENCES issue_headers(company_id,id);
ALTER TABLE production_return_headers
  ADD CONSTRAINT production_return_headers_origin_check
  CHECK ((production_id IS NOT NULL AND issue_id IS NULL)
      OR (production_id IS NULL AND issue_id IS NOT NULL));

ALTER TABLE production_return_lines
  ALTER COLUMN production_id DROP NOT NULL;
ALTER TABLE production_return_lines
  ALTER COLUMN consumption_id DROP NOT NULL;
ALTER TABLE production_return_lines ADD COLUMN issue_line_id uuid;
ALTER TABLE production_return_lines
  ADD CONSTRAINT production_return_lines_company_issue_line_fk
  FOREIGN KEY (company_id,issue_line_id) REFERENCES issue_lines(company_id,id);
ALTER TABLE production_return_lines
  ADD CONSTRAINT production_return_lines_origin_check
  CHECK ((consumption_id IS NOT NULL AND issue_line_id IS NULL AND production_id IS NOT NULL)
      OR (consumption_id IS NULL AND issue_line_id IS NOT NULL AND production_id IS NULL));

CREATE UNIQUE INDEX uq_production_return_issue_line
  ON production_return_lines(company_id,return_id,issue_line_id);
CREATE INDEX idx_production_return_issue
  ON production_return_headers(company_id,issue_id);
