-- The bootstrap-created companies table can be intentionally minimal; add the full profile fields used by settings and tax calculations.
ALTER TABLE companies
 ADD COLUMN IF NOT EXISTS gstin varchar(15),
 ADD COLUMN IF NOT EXISTS state_code char(2),
 ADD COLUMN IF NOT EXISTS base_currency char(3) NOT NULL DEFAULT 'INR',
 ADD COLUMN IF NOT EXISTS timezone varchar(60) NOT NULL DEFAULT 'Asia/Kolkata',
 ADD COLUMN IF NOT EXISTS status varchar(20) NOT NULL DEFAULT 'active',
 ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
 ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE customers ADD COLUMN IF NOT EXISTS state_code char(2);
-- Dedicated company-scoped sales invoicing, with optional E-Way Bill / e-Invoice flags.
ALTER TABLE companies
  ADD COLUMN IF NOT EXISTS invoice_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS ewaybill_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS einvoice_enabled boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS sales_invoices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 invoice_number varchar(60) NOT NULL, invoice_date date NOT NULL, customer_id uuid NOT NULL,
 customer_gstin varchar(15), billing_address text, shipping_address text, place_of_supply_state_code char(2),
 reverse_charge boolean NOT NULL DEFAULT false, vehicle_number varchar(30), transporter_name varchar(160),
 eway_bill_number varchar(40), eway_bill_status varchar(20) NOT NULL DEFAULT 'not_requested',
 einvoice_irn varchar(100), einvoice_ack_number varchar(40), einvoice_status varchar(20) NOT NULL DEFAULT 'not_requested',
 taxable_value numeric(18,2) NOT NULL DEFAULT 0, cgst_total numeric(18,2) NOT NULL DEFAULT 0,
 sgst_total numeric(18,2) NOT NULL DEFAULT 0, igst_total numeric(18,2) NOT NULL DEFAULT 0,
 grand_total numeric(18,2) NOT NULL DEFAULT 0, notes text,
 status varchar(20) NOT NULL DEFAULT 'issued' CHECK(status IN ('draft','issued','cancelled')),
 created_by uuid REFERENCES app_users(id), created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id), UNIQUE(company_id,invoice_number),
 FOREIGN KEY(company_id,customer_id) REFERENCES customers(company_id,id)
);
CREATE TABLE IF NOT EXISTS sales_invoice_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 invoice_id uuid NOT NULL, line_no integer NOT NULL, material_id uuid, description varchar(300) NOT NULL,
 hsn_sac varchar(20), quantity numeric(18,3) NOT NULL CHECK(quantity>0), unit varchar(20) NOT NULL DEFAULT 'NOS',
 unit_price numeric(18,4) NOT NULL CHECK(unit_price>=0), discount_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK(discount_amount>=0),
 gst_rate numeric(5,2) NOT NULL DEFAULT 0 CHECK(gst_rate>=0 AND gst_rate<=100), taxable_value numeric(18,2) NOT NULL,
 cgst_amount numeric(18,2) NOT NULL DEFAULT 0, sgst_amount numeric(18,2) NOT NULL DEFAULT 0,
 igst_amount numeric(18,2) NOT NULL DEFAULT 0, line_total numeric(18,2) NOT NULL,
 UNIQUE(company_id,invoice_id,line_no),
 FOREIGN KEY(company_id,invoice_id) REFERENCES sales_invoices(company_id,id) ON DELETE CASCADE,
 FOREIGN KEY(company_id,material_id) REFERENCES materials(company_id,id)
);
CREATE INDEX IF NOT EXISTS idx_sales_invoices_company_date ON sales_invoices(company_id,invoice_date DESC);
CREATE INDEX IF NOT EXISTS idx_sales_invoice_lines_invoice ON sales_invoice_lines(company_id,invoice_id,line_no);
ALTER TABLE sales_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_invoices FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sales_invoices_company_scope ON sales_invoices;
CREATE POLICY sales_invoices_company_scope ON sales_invoices USING(company_id=nullif(current_setting('app.company_id',true),'')::uuid) WITH CHECK(company_id=nullif(current_setting('app.company_id',true),'')::uuid);
ALTER TABLE sales_invoice_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_invoice_lines FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sales_invoice_lines_company_scope ON sales_invoice_lines;
CREATE POLICY sales_invoice_lines_company_scope ON sales_invoice_lines USING(company_id=nullif(current_setting('app.company_id',true),'')::uuid) WITH CHECK(company_id=nullif(current_setting('app.company_id',true),'')::uuid);

GRANT SELECT,INSERT,UPDATE,DELETE ON sales_invoices,sales_invoice_lines TO ab_erp_app;
