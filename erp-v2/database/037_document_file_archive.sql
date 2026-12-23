-- Company-scoped POD attachments and generated report PDF archive.
CREATE TABLE erp_document_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  module_code varchar(24) NOT NULL CHECK (module_code IN ('dispatch','reports')),
  entity_id uuid NULL,
  reference_number varchar(120) NULL,
  file_name varchar(180) NOT NULL,
  content_type varchar(100) NOT NULL CHECK (content_type IN ('application/pdf','image/jpeg','image/png')),
  file_size integer NOT NULL CHECK (file_size > 0 AND file_size <= 4194304),
  sha256 varchar(64) NOT NULL,
  file_data bytea NOT NULL,
  uploaded_by uuid NULL REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT erp_document_files_company_id_id_key UNIQUE(company_id,id),
  CONSTRAINT erp_document_files_dispatch_fk FOREIGN KEY(company_id,entity_id)
    REFERENCES dispatch_headers(company_id,id) ON DELETE CASCADE,
  CONSTRAINT erp_document_files_module_entity_check CHECK (
    (module_code='dispatch' AND entity_id IS NOT NULL) OR
    (module_code='reports' AND entity_id IS NULL)
  )
);
CREATE INDEX idx_erp_document_files_company_module_created
  ON erp_document_files(company_id,module_code,created_at DESC);
ALTER TABLE erp_document_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp_document_files FORCE ROW LEVEL SECURITY;
CREATE POLICY erp_document_files_company_policy ON erp_document_files
  USING (company_id = NULLIF(current_setting('app.company_id',true),'')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id',true),'')::uuid);
GRANT SELECT,INSERT,DELETE ON erp_document_files TO ab_erp_app;
