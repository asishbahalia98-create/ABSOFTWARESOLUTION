-- Enable a first-class WIP material category so intermediate production stages
-- can be received through QA and consumed by a later production stage.
ALTER TABLE materials DROP CONSTRAINT IF EXISTS materials_category_check;
ALTER TABLE materials ADD CONSTRAINT materials_category_check
 CHECK (category IN ('raw_material','bought_out','finished_good','packing','consumable','work_in_progress'));
