-- Company-scoped, concurrency-safe document numbering for core manufacturing transactions.
-- Existing non-empty numbers are preserved. Blank numbers are generated inside the insert transaction.
CREATE TABLE IF NOT EXISTS erp_document_sequences (
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  document_type varchar(40) NOT NULL,
  document_year integer NOT NULL,
  last_value bigint NOT NULL DEFAULT 0 CHECK (last_value >= 0),
  PRIMARY KEY (company_id, document_type, document_year)
);
ALTER TABLE erp_document_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE erp_document_sequences FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS erp_document_sequences_company_scope ON erp_document_sequences;
CREATE POLICY erp_document_sequences_company_scope ON erp_document_sequences
  USING (company_id = nullif(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = nullif(current_setting('app.company_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON erp_document_sequences TO ab_erp_app;

CREATE OR REPLACE FUNCTION next_erp_document_number(
  p_company_id uuid, p_document_type text, p_prefix text, p_document_date date
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_year integer := EXTRACT(YEAR FROM COALESCE(p_document_date, CURRENT_DATE))::integer;
  v_next bigint;
BEGIN
  INSERT INTO erp_document_sequences(company_id, document_type, document_year, last_value)
  VALUES (p_company_id, p_document_type, v_year, 1)
  ON CONFLICT (company_id, document_type, document_year)
  DO UPDATE SET last_value = erp_document_sequences.last_value + 1
  RETURNING last_value INTO v_next;
  RETURN p_prefix || '-' || v_year::text || '-' || lpad(v_next::text, 6, '0');
END;
$$;
REVOKE ALL ON FUNCTION next_erp_document_number(uuid, text, text, date) FROM PUBLIC;

CREATE OR REPLACE FUNCTION assign_erp_document_number()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_date date := CURRENT_DATE;
BEGIN
  -- Keep NEW-column access inside table-specific branches: PostgreSQL trigger records
  -- have different row types, so a combined boolean expression can evaluate a field
  -- that does not exist on the current table.
  IF TG_TABLE_NAME = 'production_orders' THEN
    IF COALESCE(BTRIM(NEW.production_number), '') = '' THEN
      NEW.production_number := next_erp_document_number(NEW.company_id, 'production', 'PRD', NEW.production_date);
    END IF;
  ELSIF TG_TABLE_NAME = 'ppc_plans' THEN
    IF COALESCE(BTRIM(NEW.plan_number), '') = '' THEN
      NEW.plan_number := next_erp_document_number(NEW.company_id, 'planning', 'PLN', NEW.plan_date);
    END IF;
  ELSIF TG_TABLE_NAME = 'issue_headers' THEN
    IF COALESCE(BTRIM(NEW.issue_number), '') = '' THEN
      NEW.issue_number := next_erp_document_number(NEW.company_id, 'issue', 'ISS', NEW.issue_date);
    END IF;
  ELSIF TG_TABLE_NAME = 'production_return_headers' THEN
    IF COALESCE(BTRIM(NEW.return_number), '') = '' THEN
      NEW.return_number := next_erp_document_number(NEW.company_id, 'return', 'RET', NEW.return_date);
    END IF;
  ELSIF TG_TABLE_NAME = 'production_outputs' THEN
    IF COALESCE(BTRIM(NEW.lot_number), '') = '' THEN
      SELECT production_date INTO v_date FROM production_orders
        WHERE company_id = NEW.company_id AND id = NEW.production_id;
      NEW.lot_number := next_erp_document_number(NEW.company_id, 'fg_lot', 'FGLOT', COALESCE(v_date, CURRENT_DATE));
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS production_orders_auto_number ON production_orders;
CREATE TRIGGER production_orders_auto_number BEFORE INSERT ON production_orders
FOR EACH ROW EXECUTE FUNCTION assign_erp_document_number();
DROP TRIGGER IF EXISTS ppc_plans_auto_number ON ppc_plans;
CREATE TRIGGER ppc_plans_auto_number BEFORE INSERT ON ppc_plans
FOR EACH ROW EXECUTE FUNCTION assign_erp_document_number();
DROP TRIGGER IF EXISTS issue_headers_auto_number ON issue_headers;
CREATE TRIGGER issue_headers_auto_number BEFORE INSERT ON issue_headers
FOR EACH ROW EXECUTE FUNCTION assign_erp_document_number();
DROP TRIGGER IF EXISTS production_return_headers_auto_number ON production_return_headers;
CREATE TRIGGER production_return_headers_auto_number BEFORE INSERT ON production_return_headers
FOR EACH ROW EXECUTE FUNCTION assign_erp_document_number();
DROP TRIGGER IF EXISTS production_outputs_auto_lot_number ON production_outputs;
CREATE TRIGGER production_outputs_auto_lot_number BEFORE INSERT ON production_outputs
FOR EACH ROW EXECUTE FUNCTION assign_erp_document_number();

COMMENT ON FUNCTION assign_erp_document_number() IS
'Assigns missing production, planning, material issue, production return and finished-goods lot identifiers using company/year-scoped transactional sequences.';
