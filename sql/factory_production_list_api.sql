-- ═══════════════════════════════════════════════════════════════
-- รายการแจ้งผลิต → ให้ Google Apps Script ดึงไปทำ PDF/ส่งอีเมลอัตโนมัติ
-- รันใน Supabase ของ FACTORY (SQL Editor) ครั้งเดียว (รันซ้ำได้)
--
-- เรียงรายการตามลำดับ seq เดียวกับหน้าในแอป
-- เกณฑ์เดียวกับหน้า "รายการแจ้งผลิต": คลัง raw / matcha / finish,
-- ใช้งานอยู่, ตั้ง Min > 0, stock <= Min, ต้องผลิต = Max - stock
--
-- ความปลอดภัย: ฟังก์ชันตอบเฉพาะเมื่อส่ง "รหัสลับ" ถูกต้อง
-- รหัสลับสร้างอัตโนมัติและเก็บใน Vault (ไม่อยู่ในโค้ด/GitHub)
-- ═══════════════════════════════════════════════════════════════

-- 1) สร้างรหัสลับ (ถ้ายังไม่มี)
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'production_list_key') then
    perform vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'production_list_key', 'รหัสลับให้ Apps Script ดึงรายการแจ้งผลิต');
  end if;
end $$;

-- 2) ฟังก์ชันดึงรายการ
create or replace function public.get_production_list(p_key text)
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
             'pg',    pg,
             'name',  name,
             'stock', coalesce(stock,0),
             'min',   min_stock,
             'max',   coalesce(max_stock,0),
             'need',  greatest(0, coalesce(max_stock,0) - coalesce(stock,0))
           ) order by
             case pg when 'raw' then 1 when 'matcha' then 2 else 3 end,
             coalesce(seq, 0),      -- ลำดับเดียวกับในระบบ (หมวด/ประเภทเรียงต่อกัน)
             code)
    from items
    where is_active = true
      and pg in ('raw','matcha','finish')
      and coalesce(min_stock,0) > 0
      and coalesce(stock,0) <= min_stock
  ), '[]'::jsonb);
end;
$$;

grant execute on function public.get_production_list(text) to anon, authenticated;

-- 3) ดูรหัสลับ เพื่อนำไปใส่ใน Apps Script (Script property ชื่อ PROD_KEY)
--    เก็บเป็นความลับ ห้ามโพสต์ในแชท/ที่สาธารณะ
select decrypted_secret as prod_key from vault.decrypted_secrets where name = 'production_list_key';
