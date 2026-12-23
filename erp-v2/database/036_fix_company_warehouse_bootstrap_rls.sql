-- Keep company bootstrap warehouse creation compatible with FORCE ROW LEVEL SECURITY.
CREATE OR REPLACE FUNCTION create_default_warehouse_locations()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM set_config('app.company_id',NEW.id::text,true);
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
