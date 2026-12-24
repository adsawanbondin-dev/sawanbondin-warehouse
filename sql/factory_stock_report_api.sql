-- ═══════════════════════════════════════════════════════════════
-- รายงานยอดคงเหลือสินค้าสำเร็จรูป → ให้ Google Apps Script ดึงไปทำ PDF/ส่ง LINE
-- รันใน Supabase ของ FACTORY (SQL Editor) ครั้งเดียว (รันซ้ำได้)
--
-- ใช้รหัสลับตัวเดิม (production_list_key) ที่ตั้งไว้แล้วจาก factory_production_list_api.sql
-- (ถ้ายังไม่เคยรันไฟล์นั้น ให้รันไฟล์นั้นก่อน)
-- แสดงสินค้าสำเร็จรูป (pg = finish) ที่ใช้งานอยู่ "ทุกรายการ" เรียงตาม seq เดียวกับหน้าในแอป
-- ═══════════════════════════════════════════════════════════════

create or replace function public.get_finished_stock(p_key text)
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

  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'name',   name,
             'subcat', coalesce(subcat, ''),
             'stock',  coalesce(stock, 0)
           ) order by coalesce(seq, 0), code)
    from items
    where is_active = true
      and pg = 'finish'
  ), '[]'::jsonb);
end;
$$;

grant execute on function public.get_finished_stock(text) to anon, authenticated;
