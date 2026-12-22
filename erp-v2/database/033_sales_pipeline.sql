-- Complete the Sales commercial pipeline: quotation -> customer PO / sales order -> invoice reference.
CREATE TABLE IF NOT EXISTS sales_quotations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 quotation_number varchar(60) NOT NULL,
 quotation_date date NOT NULL,
 valid_until date,
 customer_id uuid NOT NULL,
 customer_reference varchar(100),
 subject varchar(240),
 terms text,
 notes text,
 status varchar(20) NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','sent','accepted','rejected','expired','converted','cancelled')),
 taxable_value numeric(18,2) NOT NULL DEFAULT 0,
 tax_value numeric(18,2) NOT NULL DEFAULT 0,
 grand_total numeric(18,2) NOT NULL DEFAULT 0,
 created_by uuid REFERENCES app_users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id), UNIQUE(company_id,quotation_number),
 FOREIGN KEY(company_id,customer_id) REFERENCES customers(company_id,id)
);
CREATE TABLE IF NOT EXISTS sales_quotation_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 quotation_id uuid NOT NULL,
 line_no integer NOT NULL,
 material_id uuid,
 description varchar(300) NOT NULL,
 quantity numeric(18,3) NOT NULL CHECK(quantity>0),
 unit varchar(20) NOT NULL DEFAULT 'NOS',
 unit_price numeric(18,4) NOT NULL CHECK(unit_price>=0),
 gst_rate numeric(5,2) NOT NULL DEFAULT 0 CHECK(gst_rate>=0 AND gst_rate<=100),
 taxable_value numeric(18,2) NOT NULL,
 tax_value numeric(18,2) NOT NULL,
 line_total numeric(18,2) NOT NULL,
 UNIQUE(company_id,quotation_id,line_no),
 FOREIGN KEY(company_id,quotation_id) REFERENCES sales_quotations(company_id,id) ON DELETE CASCADE,
 FOREIGN KEY(company_id,material_id) REFERENCES materials(company_id,id)
);
CREATE TABLE IF NOT EXISTS sales_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 order_number varchar(60) NOT NULL,
 order_date date NOT NULL,
 customer_id uuid NOT NULL,
 customer_po_number varchar(100),
 expected_delivery_date date,
 source_quotation_id uuid,
 status varchar(24) NOT NULL DEFAULT 'confirmed' CHECK(status IN ('draft','confirmed','partially_dispatched','dispatched','invoiced','cancelled')),
 taxable_value numeric(18,2) NOT NULL DEFAULT 0,
 tax_value numeric(18,2) NOT NULL DEFAULT 0,
 grand_total numeric(18,2) NOT NULL DEFAULT 0,
 notes text,
 created_by uuid REFERENCES app_users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id), UNIQUE(company_id,order_number),
 FOREIGN KEY(company_id,customer_id) REFERENCES customers(company_id,id),
 FOREIGN KEY(company_id,source_quotation_id) REFERENCES sales_quotations(company_id,id)
);
CREATE UNIQUE INDEX IF NOT EXISTS sales_orders_one_per_quotation ON sales_orders(company_id,source_quotation_id) WHERE source_quotation_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS sales_order_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 sales_order_id uuid NOT NULL,
 line_no integer NOT NULL,
 material_id uuid,
 description varchar(300) NOT NULL,
 quantity numeric(18,3) NOT NULL CHECK(quantity>0),
 unit varchar(20) NOT NULL DEFAULT 'NOS',
 unit_price numeric(18,4) NOT NULL CHECK(unit_price>=0),
 gst_rate numeric(5,2) NOT NULL DEFAULT 0 CHECK(gst_rate>=0 AND gst_rate<=100),
 taxable_value numeric(18,2) NOT NULL,
 tax_value numeric(18,2) NOT NULL,
 line_total numeric(18,2) NOT NULL,
 UNIQUE(company_id,sales_order_id,line_no),
 FOREIGN KEY(company_id,sales_order_id) REFERENCES sales_orders(company_id,id) ON DELETE CASCADE,
 FOREIGN KEY(company_id,material_id) REFERENCES materials(company_id,id)
);
ALTER TABLE sales_invoices ADD COLUMN IF NOT EXISTS sales_order_id uuid;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sales_invoices_company_order_fk') THEN
  ALTER TABLE sales_invoices ADD CONSTRAINT sales_invoices_company_order_fk
   FOREIGN KEY(company_id,sales_order_id) REFERENCES sales_orders(company_id,id);
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS sales_quotations_company_date_idx ON sales_quotations(company_id,quotation_date DESC);
CREATE INDEX IF NOT EXISTS sales_orders_company_date_idx ON sales_orders(company_id,order_date DESC);
CREATE INDEX IF NOT EXISTS sales_order_lines_order_idx ON sales_order_lines(company_id,sales_order_id,line_no);
ALTER TABLE sales_quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_quotations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sales_quotations_company_scope ON sales_quotations;
CREATE POLICY sales_quotations_company_scope ON sales_quotations USING(company_id=nullif(current_setting('app.company_id',true),'')::uuid) WITH CHECK(company_id=nullif(current_setting('app.company_id',true),'')::uuid);
ALTER TABLE sales_quotation_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_quotation_lines FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sales_quotation_lines_company_scope ON sales_quotation_lines;
CREATE POLICY sales_quotation_lines_company_scope ON sales_quotation_lines USING(company_id=nullif(current_setting('app.company_id',true),'')::uuid) WITH CHECK(company_id=nullif(current_setting('app.company_id',true),'')::uuid);
ALTER TABLE sales_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_orders FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sales_orders_company_scope ON sales_orders;
CREATE POLICY sales_orders_company_scope ON sales_orders USING(company_id=nullif(current_setting('app.company_id',true),'')::uuid) WITH CHECK(company_id=nullif(current_setting('app.company_id',true),'')::uuid);
ALTER TABLE sales_order_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_order_lines FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sales_order_lines_company_scope ON sales_order_lines;
CREATE POLICY sales_order_lines_company_scope ON sales_order_lines USING(company_id=nullif(current_setting('app.company_id',true),'')::uuid) WITH CHECK(company_id=nullif(current_setting('app.company_id',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE,DELETE ON sales_quotations,sales_quotation_lines,sales_orders,sales_order_lines TO ab_erp_app;
GRANT SELECT,UPDATE ON sales_invoices TO ab_erp_app;
CREATE OR REPLACE FUNCTION assign_sales_document_number() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $sales_number$
BEGIN
 IF TG_TABLE_NAME='sales_quotations' THEN
  IF COALESCE(BTRIM(NEW.quotation_number),'')='' THEN
   NEW.quotation_number:=next_erp_document_number(NEW.company_id,'quotation','QUO',NEW.quotation_date);
  END IF;
 ELSIF TG_TABLE_NAME='sales_orders' THEN
  IF COALESCE(BTRIM(NEW.order_number),'')='' THEN
   NEW.order_number:=next_erp_document_number(NEW.company_id,'sales_order','SO',NEW.order_date);
  END IF;
 END IF;
 RETURN NEW;
END $sales_number$;
DROP TRIGGER IF EXISTS sales_quotations_auto_number ON sales_quotations;
CREATE TRIGGER sales_quotations_auto_number BEFORE INSERT ON sales_quotations FOR EACH ROW EXECUTE FUNCTION assign_sales_document_number();
DROP TRIGGER IF EXISTS sales_orders_auto_number ON sales_orders;
CREATE TRIGGER sales_orders_auto_number BEFORE INSERT ON sales_orders FOR EACH ROW EXECUTE FUNCTION assign_sales_document_number();
