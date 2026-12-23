-- Add dedicated WIP, Assembly and Rework warehouse destinations and material categories.
-- Production outputs stay on QA-HOLD; QA approval releases accepted quantities to the
-- warehouse mapped to the material category.

ALTER TABLE materials DROP CONSTRAINT IF EXISTS materials_category_check;
ALTER TABLE materials ADD CONSTRAINT materials_category_check
  CHECK (category IN (
    'raw_material','bought_out','finished_good','packing','consumable',
    'work_in_progress','assy','rework'
  ));

ALTER TABLE warehouse_locations DROP CONSTRAINT IF EXISTS warehouse_locations_location_type_check;
ALTER TABLE warehouse_locations ADD CONSTRAINT warehouse_locations_location_type_check
  CHECK (location_type IN (
    'raw_material','finished_goods','rejection','hold','other',
    'work_in_progress','assy','rework'
  ));

INSERT INTO warehouse_locations(company_id,location_code,location_name,location_type)
SELECT c.id,v.location_code,v.location_name,v.location_type
FROM companies c
CROSS JOIN (VALUES
  ('WIP-WH','WIP Warehouse','work_in_progress'),
  ('ASSY-WH','Assembly Warehouse','assy'),
  ('REWORK-WH','Rework Warehouse','rework')
) AS v(location_code,location_name,location_type)
ON CONFLICT(company_id,location_code) DO UPDATE
SET location_name=EXCLUDED.location_name,
    location_type=EXCLUDED.location_type,
    is_active=true,
    updated_at=now();

CREATE OR REPLACE FUNCTION create_default_warehouse_locations()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO warehouse_locations(company_id,location_code,location_name,location_type)
  VALUES
    (NEW.id,'RM-WH','Raw Material Warehouse','raw_material'),
    (NEW.id,'FG-WH','Finished Goods Warehouse','finished_goods'),
    (NEW.id,'WIP-WH','WIP Warehouse','work_in_progress'),
    (NEW.id,'ASSY-WH','Assembly Warehouse','assy'),
    (NEW.id,'REWORK-WH','Rework Warehouse','rework')
  ON CONFLICT(company_id,location_code) DO NOTHING;
  RETURN NEW;
END;
$$;
