-- ยืม-คืน Booth | Workshop : แยกสถานะ/ผู้จัดต่อส่วน + เก็บยอดนับจริง
-- รันในโปรเจกต์ Supabase ของ Tea House (ที่มีตาราง booth_borrows)
-- รันซ้ำได้อย่างปลอดภัย: ส่วนที่ย้ายข้อมูลเดิมจะทำเฉพาะครั้งแรกเท่านั้น

DO $$
DECLARE first_run boolean;
BEGIN
  first_run := NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'booth_borrows' AND column_name = 'store_status'
  );

  -- 1) ระดับใบยืม: สถานะและผู้จัดแยกตามส่วน
  ALTER TABLE booth_borrows
    ADD COLUMN IF NOT EXISTS store_status        text DEFAULT 'draft',
    ADD COLUMN IF NOT EXISTS store_borrow_by     text,
    ADD COLUMN IF NOT EXISTS store_borrowed_at   timestamptz,
    ADD COLUMN IF NOT EXISTS store_return_by     text,
    ADD COLUMN IF NOT EXISTS store_returned_at   timestamptz,
    ADD COLUMN IF NOT EXISTS store_note          text,
    ADD COLUMN IF NOT EXISTS product_status      text DEFAULT 'draft',
    ADD COLUMN IF NOT EXISTS product_borrow_by   text,
    ADD COLUMN IF NOT EXISTS product_borrowed_at timestamptz,
    ADD COLUMN IF NOT EXISTS product_return_by   text,
    ADD COLUMN IF NOT EXISTS product_returned_at timestamptz,
    ADD COLUMN IF NOT EXISTS product_note        text;

  -- 2) ระดับรายการ: ยอดนับจริง + ยอดที่ตัด/บวกสต็อกไปแล้ว (กันตัดซ้ำ/บวกซ้ำ)
  ALTER TABLE booth_borrow_items
    ADD COLUMN IF NOT EXISTS qty_counted     numeric,                              -- นับจริงตอนคืน (null = ยังไม่นับ)
    ADD COLUMN IF NOT EXISTS qty_out_applied numeric NOT NULL DEFAULT 0,           -- ยอดที่หักสต็อกไปแล้ว
    ADD COLUMN IF NOT EXISTS qty_in_applied  numeric NOT NULL DEFAULT 0,           -- ยอดที่บวกกลับสต็อกไปแล้ว
    ADD COLUMN IF NOT EXISTS out_lots        jsonb   NOT NULL DEFAULT '[]'::jsonb; -- lot ของ Factory ที่หักไป

  -- 3) ใบยืมเดิม (ครั้งแรกเท่านั้น): ย้ายหมายเหตุ/ผู้รับคืนมาไว้ระดับใบยืม
  --    และตั้งสถานะ 'legacy' เพราะระบบเดิมไม่ได้บันทึกว่าตัดสต็อกไปแล้วหรือยัง
  --    จึงไม่ให้กดตัด/บวกสต็อกซ้ำ
  IF first_run THEN
    UPDATE booth_borrows b SET
      store_note        = (SELECT i.note          FROM booth_borrow_items i WHERE i.borrow_id = b.id AND i.section = 'store'   AND i.note          IS NOT NULL LIMIT 1),
      product_note      = (SELECT i.note          FROM booth_borrow_items i WHERE i.borrow_id = b.id AND i.section = 'product' AND i.note          IS NOT NULL LIMIT 1),
      store_return_by   = (SELECT i.receiver_name FROM booth_borrow_items i WHERE i.borrow_id = b.id AND i.section = 'store'   AND i.receiver_name IS NOT NULL LIMIT 1),
      product_return_by = (SELECT i.receiver_name FROM booth_borrow_items i WHERE i.borrow_id = b.id AND i.section = 'product' AND i.receiver_name IS NOT NULL LIMIT 1),
      store_status      = 'legacy',
      product_status    = 'legacy';
  END IF;
END $$;
