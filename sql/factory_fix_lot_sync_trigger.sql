-- ═══════════════════════════════════════════════════════════════
-- แก้ตัวรวมยอดจาก lot (trigger trg_sync_item_from_lot) ไม่ให้ทับยอดสินค้าที่ "ไม่ใช้ lot"
-- รันใน Supabase ของ FACTORY (SQL Editor) ครั้งเดียว (รันซ้ำได้)
--
-- เดิม: ทุกครั้งที่ lots เปลี่ยน → items.stock = ผลรวม lot (ทับยอดจริงของสินค้าที่รับ/เบิกโดยไม่ผูก lot)
-- ใหม่: ทำเหมือนเดิมเฉพาะสินค้าที่ใช้ lot จริง (ตาม factory/config.js)
--         • raw, matcha, oem, sample
--         • finish เฉพาะหมวด Finely Ground, ซองขาว, ซองฟอยล์เงิน, ซองสกรีน
--       สินค้าอื่น (กระปุก กล่อง ห่อ แพ็คเกจ บรรจุภัณฑ์ อุปกรณ์ ฯลฯ) ใช้ยอดรวมอย่างเดียว ไม่ถูกทับ
-- ไม่แก้ข้อมูลใดๆ — เปลี่ยนเฉพาะวิธีทำงานของฟังก์ชัน
-- ═══════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.sync_item_from_lot_stock()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
  v_pg  text;
  v_sub text;
BEGIN
  IF current_setting('myapp.syncing', true) = 'true' THEN
    RETURN NEW;
  END IF;

  -- สินค้านี้ใช้ lot จริงหรือไม่ (ไม่ใช้ → ไม่ยุ่งกับยอดรวม)
  SELECT pg, subcat INTO v_pg, v_sub FROM items WHERE code = NEW.item_code;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF NOT (
       v_pg IN ('raw', 'matcha', 'oem', 'sample')
    OR (v_pg = 'finish' AND v_sub IN ('Finely Ground', 'ซองขาว', 'ซองฟอยล์เงิน', 'ซองสกรีน'))
  ) THEN
    RETURN NEW;
  END IF;

  PERFORM set_config('myapp.syncing', 'true', true);
  UPDATE items
  SET stock = (
    SELECT COALESCE(SUM(stock), 0)
    FROM lots
    WHERE item_code = NEW.item_code
  ),
  updated_at = now()
  WHERE code = NEW.item_code;
  PERFORM set_config('myapp.syncing', 'false', true);
  RETURN NEW;
END;
$function$;

-- ─────────────────────────────────────────────────────────────
-- ย้อนกลับเป็นแบบเดิม (ถ้าต้องการยกเลิก) — รันบล็อกนี้แทน:
--
-- CREATE OR REPLACE FUNCTION public.sync_item_from_lot_stock()
-- RETURNS trigger LANGUAGE plpgsql AS $function$
-- BEGIN
--   IF current_setting('myapp.syncing', true) = 'true' THEN RETURN NEW; END IF;
--   PERFORM set_config('myapp.syncing', 'true', true);
--   UPDATE items SET stock = (SELECT COALESCE(SUM(stock), 0) FROM lots WHERE item_code = NEW.item_code),
--     updated_at = now() WHERE code = NEW.item_code;
--   PERFORM set_config('myapp.syncing', 'false', true);
--   RETURN NEW;
-- END; $function$;
-- ─────────────────────────────────────────────────────────────
