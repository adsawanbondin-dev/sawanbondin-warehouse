-- รันใน Supabase ของ Tea House (รันซ้ำได้ ไม่เสียหาย)
-- เก็บ lot ที่เลือกไว้ก่อนกดยืนยันเบิก (Factory lots.id)
alter table public.booth_borrow_items
  add column if not exists pick_lot_id bigint;
