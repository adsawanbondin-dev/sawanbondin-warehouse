-- ═══════════════════════════════════════════════════════════════
-- ยืม-คืน Booth | Workshop: รวมรายการซ้ำเป็นแถวเดียว + เก็บวันที่เพิ่มแต่ละครั้ง
-- รันใน Supabase ของ TEA HOUSE (SQL Editor) ครั้งเดียว (รันซ้ำได้ ไม่เสียหาย)
--
-- 1) เพิ่มคอลัมน์ qty_log เก็บประวัติการเพิ่มจำนวน [{at, qty}, ...]
-- 2) ใส่ประวัติให้แถวเก่า (ใช้เวลาสร้างแถวถ้ามี)
-- 3) รวมแถวที่เป็นสินค้าเดียวกันในใบเดียวกัน/ส่วนเดียวกัน → แถวเดียว
--    (รวมจำนวนเบิก/คืน/นับจริง/ที่หัก/ที่บวกกลับ และรวม lot ที่หักไว้) ไม่รวมรายการนอกคลัง
--    ข้ามกลุ่มที่เลือก lot ไว้ไม่เหมือนกัน เพื่อไม่ให้ข้อมูล lot ผิด
-- ═══════════════════════════════════════════════════════════════

alter table public.booth_borrow_items
  add column if not exists qty_log jsonb not null default '[]'::jsonb;

-- ใส่ประวัติเริ่มต้นให้แถวที่ยังไม่มี
update public.booth_borrow_items i
set qty_log = jsonb_build_array(jsonb_build_object('at', to_jsonb(i)->>'created_at', 'qty', i.qty_borrowed))
where i.qty_log = '[]'::jsonb;

-- รวมแถวซ้ำ (อยู่ในบล็อกเดียว เพื่อให้ตารางชั่วคราวใช้ได้ตลอดบล็อก)
do $$
begin
  create temp table _bb_merge on commit drop as
  select min(i.id) as keep_id, i.borrow_id, i.section, i.item_code,
         sum(i.qty_borrowed)     as qty_borrowed,
         sum(i.qty_out_applied)  as qty_out_applied,
         sum(i.qty_in_applied)   as qty_in_applied,
         sum(i.qty_returned)     as qty_returned,
         sum(i.qty_counted)      as qty_counted,
         (select coalesce(jsonb_agg(e order by e->>'at' nulls first), '[]'::jsonb)
            from public.booth_borrow_items x, jsonb_array_elements(x.qty_log) e
           where x.borrow_id = i.borrow_id and x.section = i.section and x.item_code = i.item_code) as qty_log,
         (select coalesce(jsonb_agg(o), '[]'::jsonb)
            from public.booth_borrow_items x, jsonb_array_elements(x.out_lots) o
           where x.borrow_id = i.borrow_id and x.section = i.section and x.item_code = i.item_code) as out_lots
  from public.booth_borrow_items i
  where i.item_code is not null and i.item_code <> '__custom__'
  group by i.borrow_id, i.section, i.item_code
  having count(*) > 1 and count(distinct coalesce(i.pick_lot_id, -1)) = 1;

  update public.booth_borrow_items t
  set qty_borrowed    = m.qty_borrowed,
      qty_out_applied = coalesce(m.qty_out_applied, 0),
      qty_in_applied  = coalesce(m.qty_in_applied, 0),
      qty_returned    = m.qty_returned,
      qty_counted     = m.qty_counted,
      qty_log         = m.qty_log,
      out_lots        = m.out_lots
  from _bb_merge m
  where t.id = m.keep_id;

  delete from public.booth_borrow_items t
  using _bb_merge m
  where t.borrow_id = m.borrow_id and t.section = m.section and t.item_code = m.item_code
    and t.id <> m.keep_id;
end $$;
