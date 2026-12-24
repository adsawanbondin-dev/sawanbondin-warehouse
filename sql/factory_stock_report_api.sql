-- ═══════════════════════════════════════════════════════════════
-- รายงานยอดคงเหลือของคลังที่เลือก → ให้ Google Apps Script ดึงไปทำ PDF/ส่ง LINE
-- รันใน Supabase ของ FACTORY (SQL Editor) ครั้งเดียว (รันซ้ำได้)
--
-- ใช้รหัสลับตัวเดิม (production_list_key) ที่ตั้งไว้แล้วจาก factory_production_list_api.sql
-- (ถ้ายังไม่เคยรันไฟล์นั้น ให้รันไฟล์นั้นก่อน)
-- แสดงสินค้าที่ใช้งานอยู่ "ทุกรายการ" ของคลังที่ระบุ เรียงตาม seq เดียวกับหน้าในแอป
-- p_pg ที่ใช้ได้: finish (สินค้าสำเร็จรูป), pack (บรรจุภัณฑ์ภายใน),
--                packaging (บรรจุภัณฑ์ภายนอก), equip (อุปกรณ์), raw, matcha
-- ═══════════════════════════════════════════════════════════════

create or replace function public.get_stock_report(p_key text, p_pg text)
returns jsonb
language plpgsql
security definer
set search_path = public, vault
as $$
declare
  k text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'production_list_key';
  if k is null or p_key is distinct from k then
    raise exception 'unauthorized';
  end if;
  if p_pg not in ('finish','pack','packaging','equip','raw','matcha') then
    raise exception 'invalid pg';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'name',   name,
             'subcat', coalesce(subcat, ''),
             'stock',  coalesce(stock, 0)
           ) order by coalesce(seq, 0), code)
    from items
    where is_active = true
      and pg = p_pg
  ), '[]'::jsonb);
end;
$$;

grant execute on function public.get_stock_report(text, text) to anon, authenticated;
