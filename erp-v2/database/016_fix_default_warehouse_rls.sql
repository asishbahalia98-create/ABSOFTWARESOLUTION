-- Fix default warehouse creation under forced company-scoped RLS.
-- The trigger sets the new company as the transaction-local tenant before inserting
-- its two default warehouse rows. The setting is automatically cleared at transaction end.
CREATE OR REPLACE FUNCTION create_default_warehouse_locations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM set_config('app.company_id', NEW.id::text, true);
  INSERT INTO warehouse_locations(company_id,location_code,location_name,location_type)
  VALUES
    (NEW.id,'RM-WH','Raw Material Warehouse','raw_material'),
    (NEW.id,'FG-WH','Finished Goods Warehouse','finished_goods')
  ON CONFLICT(company_id,location_code) DO NOTHING;
  RETURN NEW;
END;
$$;
