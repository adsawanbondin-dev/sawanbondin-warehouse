-- ═══════════════════════════════════════════════════════════════
-- แจ้งเตือน "รายการแจ้งผลิต" เข้า LINE ทุกวัน 08:30 (เวลาไทย) — ขั้นที่ 2/2
-- รันใน Supabase ของ FACTORY หลังรันขั้นที่ 1 แล้ว  (รันซ้ำได้)
--
-- เกณฑ์เดียวกับหน้า "รายการแจ้งผลิต" ในแอป:
--   คลัง raw / matcha / finish, ใช้งานอยู่, ตั้ง Min > 0, stock <= Min
--   ต้องผลิต = Max - stock
-- ถ้าไม่มีรายการเลย จะไม่ส่งข้อความ
-- ═══════════════════════════════════════════════════════════════

create or replace function public.notify_line_production()
returns void
language plpgsql
security definer
set search_path = public, extensions, vault
as $$
declare
  tok   text;
  tgt   text;
  msgs  jsonb := '[]'::jsonb;
  buf   text;
  piece text;
  grp   record;
  it    record;
  total int;
  nout  int;
  first_in_group boolean;
begin
  select decrypted_secret into tok from vault.decrypted_secrets where name = 'line_channel_token';
  select decrypted_secret into tgt from vault.decrypted_secrets where name = 'line_target_id';
  if tok is null or tgt is null then
    raise exception 'ยังไม่ได้ตั้งค่า LINE token / target ใน Vault (รันขั้นที่ 1)';
  end if;

  select count(*), count(*) filter (where coalesce(stock,0) <= 0)
    into total, nout
  from items
  where is_active = true
    and pg in ('raw','matcha','finish')
    and coalesce(min_stock,0) > 0
    and coalesce(stock,0) <= min_stock;

  if total = 0 then
    return;
  end if;

  buf := '📋 รายการแจ้งผลิต ' || to_char(now() at time zone 'Asia/Bangkok', 'DD/MM/YYYY')
      || E'\n' || total || ' รายการ · หมดสต็อก ' || nout || ' รายการ';

  for grp in
    select * from (values (1,'raw','วัตถุดิบ'), (2,'matcha','ชาบดผงมัตจะ'), (3,'finish','สินค้าสำเร็จรูป')) as g(ord, pg, label)
    order by ord
  loop
    first_in_group := true;
    for it in
      select name, coalesce(stock,0) as stock, min_stock, coalesce(max_stock,0) as max_stock
      from items
      where is_active = true
        and pg = grp.pg
        and coalesce(min_stock,0) > 0
        and coalesce(stock,0) <= min_stock
      order by (case when coalesce(stock,0) <= 0 then -1 else stock / min_stock end), name
    loop
      piece := '';
      if first_in_group then
        piece := E'\n\n■ ' || grp.label;
        first_in_group := false;
      end if;
      piece := piece || E'\n• ' || it.name
            || E'\n   คงเหลือ ' || trim_scale(it.stock::numeric)::text
            || ' (Min ' || trim_scale(it.min_stock::numeric)::text || ')'
            || ' → ผลิต ' || trim_scale(greatest(0, it.max_stock - it.stock)::numeric)::text;

      -- LINE จำกัดข้อความละ 5,000 ตัวอักษร → แบ่งเป็นหลายข้อความ (สูงสุด 5 ข้อความต่อครั้ง)
      if length(buf) + length(piece) > 4500 then
        msgs := msgs || jsonb_build_array(jsonb_build_object('type','text','text',buf));
        buf := ltrim(piece, E'\n');
        exit when jsonb_array_length(msgs) >= 4;
      else
        buf := buf || piece;
      end if;
    end loop;
    exit when jsonb_array_length(msgs) >= 4 and length(buf) > 4500;
  end loop;

  msgs := msgs || jsonb_build_array(jsonb_build_object('type','text','text',buf));

  perform net.http_post(
    url     := 'https://api.line.me/v2/bot/message/push',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || tok),
    body    := jsonb_build_object('to', tgt, 'messages', msgs)
  );
end;
$$;

-- ฟังก์ชันนี้อ่าน Vault: ไม่ให้เรียกผ่าน API ของแอป
revoke all on function public.notify_line_production() from public, anon, authenticated;

-- ตั้งเวลา: 08:30 เวลาไทย = 01:30 UTC ทุกวัน
do $$
begin
  perform cron.unschedule('line-production-0830')
  where exists (select 1 from cron.job where jobname = 'line-production-0830');
end $$;

select cron.schedule('line-production-0830', '30 1 * * *', $cron$select public.notify_line_production();$cron$);

-- ───────── ทดสอบทันที (ไม่ต้องรอ 08:30) ─────────
--   select public.notify_line_production();
-- แล้วดูผลการส่ง (status_code 200 = สำเร็จ):
--   select id, status_code, content, created from net._http_response order by created desc limit 3;
-- ดูประวัติการรันตามเวลา:
--   select * from cron.job_run_details order by start_time desc limit 5;
-- ยกเลิกการแจ้งเตือน:
--   select cron.unschedule('line-production-0830');
