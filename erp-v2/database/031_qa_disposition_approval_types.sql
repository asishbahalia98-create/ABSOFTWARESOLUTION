-- Extend approval types for explicit QA rework and scrap disposal workflows.
ALTER TABLE approval_requests DROP CONSTRAINT IF EXISTS approval_requests_approval_type_check;
ALTER TABLE approval_requests ADD CONSTRAINT approval_requests_approval_type_check
 CHECK (approval_type IN ('material_purchase','stock_adjustment','material_issue','production_return','qa_rejection','dispatch','user_creation','qa_rework','qa_scrap_disposal'));
