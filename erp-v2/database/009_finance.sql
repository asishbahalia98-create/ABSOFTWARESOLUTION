-- Basic finance register for invoice/receipt/payment/expense tracking.
-- Apply after 008_operations.sql to a fresh isolated ERP v2 database.
CREATE TABLE finance_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
 entry_number varchar(60) NOT NULL,
 entry_date date NOT NULL,
 entry_type varchar(24) NOT NULL CHECK(entry_type IN ('sales_invoice','purchase_invoice','receipt','payment','expense','credit_note')),
 customer_id uuid,
 supplier_id uuid,
 reference_number varchar(80),
 due_date date,
 amount numeric(18,2) NOT NULL CHECK(amount>0),
 paid_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK(paid_amount>=0 AND paid_amount<=amount),
 payment_mode varchar(24),
 status varchar(16) NOT NULL DEFAULT 'open' CHECK(status IN ('open','partial','paid','cancelled')),
 notes text,
 created_by uuid REFERENCES app_users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id),UNIQUE(company_id,entry_number),
 FOREIGN KEY(company_id,customer_id) REFERENCES customers(company_id,id),
 FOREIGN KEY(company_id,supplier_id) REFERENCES suppliers(company_id,id),
 CHECK(NOT(customer_id IS NOT NULL AND supplier_id IS NOT NULL))
);
CREATE INDEX idx_finance_company_date ON finance_entries(company_id,entry_date DESC);
DO $$
BEGIN
 ALTER TABLE finance_entries ENABLE ROW LEVEL SECURITY;
 ALTER TABLE finance_entries FORCE ROW LEVEL SECURITY;
 CREATE POLICY finance_entries_company_scope ON finance_entries
 USING(company_id=nullif(current_setting('app.company_id',true),'')::uuid)
 WITH CHECK(company_id=nullif(current_setting('app.company_id',true),'')::uuid);
END $$;
