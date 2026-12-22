ALTER TABLE grn_headers DROP CONSTRAINT IF EXISTS grn_headers_status_check;
ALTER TABLE grn_headers ADD CONSTRAINT grn_headers_status_check
 CHECK(status IN ('draft','pending_qa','qa_reviewed','posted','cancelled'));
