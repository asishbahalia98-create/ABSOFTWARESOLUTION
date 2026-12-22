ALTER TABLE purchase_order_headers
 ADD COLUMN IF NOT EXISTS subtotal numeric(14,2) NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS discount_percent numeric(5,2) NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS discount_amount numeric(14,2) NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS gst_percent numeric(5,2) NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS gst_amount numeric(14,2) NOT NULL DEFAULT 0;

UPDATE purchase_order_headers
 SET subtotal=CASE WHEN subtotal=0 THEN total_amount ELSE subtotal END
 WHERE subtotal=0 AND total_amount>0;

ALTER TABLE purchase_order_headers DROP CONSTRAINT IF EXISTS purchase_order_discount_percent_check;
ALTER TABLE purchase_order_headers ADD CONSTRAINT purchase_order_discount_percent_check CHECK(discount_percent>=0 AND discount_percent<=100);
ALTER TABLE purchase_order_headers DROP CONSTRAINT IF EXISTS purchase_order_gst_percent_check;
ALTER TABLE purchase_order_headers ADD CONSTRAINT purchase_order_gst_percent_check CHECK(gst_percent>=0 AND gst_percent<=100);
ALTER TABLE purchase_order_headers DROP CONSTRAINT IF EXISTS purchase_order_amounts_nonnegative_check;
ALTER TABLE purchase_order_headers ADD CONSTRAINT purchase_order_amounts_nonnegative_check CHECK(subtotal>=0 AND discount_amount>=0 AND gst_amount>=0 AND total_amount>=0);
