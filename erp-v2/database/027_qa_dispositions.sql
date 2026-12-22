ALTER TABLE qa_work_items
 ADD COLUMN IF NOT EXISTS hold_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(hold_quantity>=0),
 ADD COLUMN IF NOT EXISTS rework_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(rework_quantity>=0),
 ADD COLUMN IF NOT EXISTS scrap_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(scrap_quantity>=0),
 ADD COLUMN IF NOT EXISTS disposition varchar(16) NOT NULL DEFAULT 'pending'
   CHECK(disposition IN ('pending','accepted','rejected','on_hold','rework','scrap','mixed'));
UPDATE qa_work_items SET disposition=CASE WHEN status='pending' THEN 'pending' WHEN status='approved' THEN 'accepted' WHEN status='rejected' THEN 'rejected' ELSE 'mixed' END;
ALTER TABLE qa_work_items DROP CONSTRAINT IF EXISTS qa_work_items_disposition_total_check;
ALTER TABLE qa_work_items ADD CONSTRAINT qa_work_items_disposition_total_check
 CHECK(accepted_quantity+rejected_quantity+hold_quantity+rework_quantity+scrap_quantity<=quantity+0.0005);
ALTER TABLE quality_inspections
 ADD COLUMN IF NOT EXISTS hold_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(hold_quantity>=0),
 ADD COLUMN IF NOT EXISTS rework_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(rework_quantity>=0),
 ADD COLUMN IF NOT EXISTS scrap_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK(scrap_quantity>=0);
ALTER TABLE quality_inspections DROP CONSTRAINT IF EXISTS quality_inspections_disposition_total_check;
ALTER TABLE quality_inspections ADD CONSTRAINT quality_inspections_disposition_total_check
 CHECK(accepted_quantity+rejected_quantity+hold_quantity+rework_quantity+scrap_quantity<=sample_quantity+0.0005);
ALTER TABLE stock_lots DROP CONSTRAINT IF EXISTS stock_lots_qa_status_check;
ALTER TABLE stock_lots ADD CONSTRAINT stock_lots_qa_status_check
 CHECK(qa_status IN ('pending','approved','rejected','on_hold','rework','scrap'));
