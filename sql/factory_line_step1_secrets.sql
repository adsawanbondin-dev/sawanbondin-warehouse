-- ═══════════════════════════════════════════════════════════════
-- แจ้งเตือน "รายการแจ้งผลิต" เข้า LINE ทุกวัน 08:30  —  ขั้นที่ 1/2
-- รันใน Supabase ของ FACTORY (SQL Editor)  รันครั้งเดียว
--
-- แทนค่า <...> สองจุดด้านล่างด้วยค่าจริงของคุณ แล้วกด Run
--   CHANNEL_ACCESS_TOKEN = Channel access token (long-lived) ของ LINE Official Account
--                          (LINE Developers > Messaging API > Channel access token)
--   USER_OR_GROUP_ID     = รหัสผู้รับ: User ID (ขึ้นต้น U...) หรือ Group ID (ขึ้นต้น C...)
--
-- ค่าเหล่านี้เก็บใน Supabase Vault (เข้ารหัส) ไม่อยู่ในโค้ดและไม่ขึ้น GitHub
-- ห้ามส่งค่า token ให้ใครหรือโพสต์ในแชท
-- ═══════════════════════════════════════════════════════════════

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('<CHANNEL_ACCESS_TOKEN>', 'line_channel_token', 'LINE Messaging API token');
select vault.create_secret('<USER_OR_GROUP_ID>',     'line_target_id',     'LINE push target (user/group id)');

-- ถ้าต้องเปลี่ยนค่าภายหลัง ให้รัน (แทนค่าใหม่):
--   select vault.update_secret((select id from vault.secrets where name='line_channel_token'), '<TOKEN_ใหม่>');
--   select vault.update_secret((select id from vault.secrets where name='line_target_id'),     '<ID_ใหม่>');
