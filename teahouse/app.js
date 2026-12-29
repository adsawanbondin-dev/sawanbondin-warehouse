/**
 * app.js — Sawanbondin Warehouse System v2
 *
 * ═══ วิธีเพิ่มคลังใหม่ ═══
 * 1. เพิ่ม entry ใน WAREHOUSE_CONFIG ด้านล่าง
 * 2. เพิ่ม nav-item และ page div ใน index.html
 * ไม่ต้องแก้ไขโค้ดส่วนอื่นเลย
 *
 * ═══ วิธีเพิ่มสินค้า ═══
 * ใช้หน้า Master → เพิ่มรายการ (ไม่ต้องแก้โค้ด)
 */

'use strict';

/* ═══════════════════════════════════════════
   CONFIG — ตั้งค่าจริงอยู่ใน config.js (โหลดก่อนไฟล์นี้)
   ห้ามแก้ตรงนี้ — ไปแก้ที่ config.js ของแต่ละหน่วยงานแทน
═══════════════════════════════════════════ */
const _CFG = window.WMS_CONFIG || {};
const SB_URL = _CFG.SB_URL || 'https://rsmcrshvcbtcxvvhdmnk.supabase.co';
const SB_KEY = _CFG.SB_KEY || 'sb_publishable__RK27ReptMhtMdc8EdA-KQ_K4zfhMwJ';
const PREFIX  = _CFG.PREFIX || 'SWBD';
// UNIFIED_CODE: ถ้าตั้งเป็นค่า เช่น 'TH' จะสร้างรหัสแบบ {PREFIX}_{UNIFIED_CODE}_0001
// รันเลขต่อเนื่องรวมทุกคลัง แทนการแยก prefix/เลขรันตามคลังแบบปกติ
const UNIFIED_CODE = _CFG.UNIFIED_CODE || null;
// ALERT_GROUPS: แบ่งแจ้งเตือนเป็นหลายกลุ่มตามคลัง เช่น { purchase:['raw','equip_th'], withdraw:['finish'] }
// ถ้าไม่ตั้งไว้ (Factory) ระบบใช้แจ้งเตือนแบบเดียวรวมทุกคลังเหมือนเดิม
const ALERT_GROUPS = _CFG.ALERT_GROUPS || null;
// SUPPLIER_FIELDS: 'days' = lead time แบบจำนวนวัน, 'date' = วันที่ส่งของรอบถัดไป, false/undefined = ไม่แสดง
// ใช้กับฟอร์มตั้งค่า Min/Max และหน้ารายการจัดซื้อ
const SUPPLIER_FIELDS = _CFG.SUPPLIER_FIELDS || null; // 'days' | 'date' | null

// WAREHOUSE_CONFIG เริ่มต้น (Factory) — Tea House override ทั้งก้อนผ่าน
// window.WMS_CONFIG.WAREHOUSE_CONFIG ใน config.js ของตัวเอง
const WAREHOUSE_CONFIG = _CFG.WAREHOUSE_CONFIG || {
  raw:       { label:'วัตถุดิบ',          prefix:'RM', hasLot:true,  lotSupplier:true,  rawFields:true,  depts:['ผลิต','คลัง'] },
  matcha:    { label:'ชาบดผงมัตจะ',       prefix:'MC', hasLot:true,  lotSupplier:true,  rawFields:false, depts:['ผลิต','คลัง'] },
  pack:      { label:'บรรจุภัณฑ์ภายใน',    prefix:'PK', hasLot:false, lotSupplier:false, rawFields:false, depts:['ผลิต','คลัง','บรรจุ','Tea House'] },
  packaging: { label:'บรรจุภัณฑ์ภายนอก',  prefix:'PA', hasLot:false, lotSupplier:false, rawFields:false, depts:['ผลิต','คลัง','บรรจุ','Tea House'] },
  equip:     { label:'อุปกรณ์',           prefix:'EQ', hasLot:false, lotSupplier:false, rawFields:false, depts:['ผลิต','คลัง','บรรจุ','Tea House'] },
  finish:    { label:'สินค้าสำเร็จรูป',  prefix:'FG', hasLot:true,  lotSupplier:false, rawFields:false, depts:['ผลิต','คลัง','บรรจุ','Tea House'] },
  sample:    { label:'ชาตัวอย่าง',          prefix:'SA', hasLot:true,  lotSupplier:true,  rawFields:false, hasExpiry:true, depts:['ผลิต','คลัง','Tea House'],
               subcats:['OEM','RD','ชาประกวด'],
               subPrefixes:{ OEM:'OEM', RD:'SWBD_RD', 'ชาประกวด':'TCT' } },
};
const WAREHOUSE_PAGES = Object.keys(WAREHOUSE_CONFIG);

// ── itemHasLot ──
// ตรวจว่า item นี้มี lot หรือไม่
// รองรับ lotSubcats: ถ้า pg มี lotSubcats จะ check subcat ของ item ด้วย
function itemHasLot(m) {
  const cfg = WAREHOUSE_CONFIG[m?.pg];
  if (!cfg) return false;
  if (!cfg.hasLot) return false;
  if (cfg.lotSubcats && cfg.lotSubcats.length > 0) {
    return cfg.lotSubcats.includes(m.subcat);
  }
  return true;
}

const ACTION_LABELS = { receive:'รับเข้า', withdraw:'เบิก', return_good:'คืนดี', return_bad:'คืนเสีย', transform_lot:'แปรรูป' };
const ACTION_BADGE  = { receive:'badge-receive', withdraw:'badge-withdraw', return_good:'badge-return-good', return_bad:'badge-return-bad', transform_lot:'badge-transform' };
const DEPT_PILL_CLS = { 'ผลิต':'dept-prod', 'คลัง':'dept-ware', 'บรรจุ':'dept-pack', 'Tea House':'dept-tea' };

/* ═══════════════════════════════════════════
   SUPABASE CLIENT
═══════════════════════════════════════════ */
const sb = window.supabase.createClient(SB_URL, SB_KEY, {
  auth: { persistSession: true, autoRefreshToken: true }
});

// Factory Supabase client สำหรับตัดสต็อก Factory
const sbFactory = window.supabase.createClient(
  'https://rsmcrshvcbtcxvvhdmnk.supabase.co',
  'sb_publishable__RK27ReptMhtMdc8EdA-KQ_K4zfhMwJ'
);

/* ═══════════════════════════════════════════
   STATE
═══════════════════════════════════════════ */
let masterDB        = [];
let locationDB      = {};    // { code: string }
let specDB          = {};    // { code: string } — สเปกอุปกรณ์
let lotDB           = {};    // { code: [{id,lot_sw,stock,updated_at}] }
let masterCatFilter = 'all';
let masterPgFilter  = '';  // คลังที่เลือกอยู่ใน Master
let masterSubFilter = '';  // หมวดหมู่ย่อยที่เลือก
let curPage         = 'master';
let currentQRPage   = null;
let camScanner      = null;
let lastCamCode     = '';
let currentUser     = null;

const txState = {};
WAREHOUSE_PAGES.forEach(pg => txState[pg] = { action:'receive', records:[] });

// Batch — persisted in localStorage so it survives page reload
const batchDB = {};
WAREHOUSE_PAGES.forEach(pg => batchDB[pg] = []);

/* ═══════════════════════════════════════════
   AUTH — Login / Logout
═══════════════════════════════════════════ */
async function initAuth() {
  const { data: { session } } = await sb.auth.getSession();
  if (session) {
    currentUser = session.user;
    hideLoginScreen();
    await boot();
    bbStartDueWatch();
  } else {
    showLoginScreen();
  }

  sb.auth.onAuthStateChange((_event, session) => {
    if (session) {
      const first = !currentUser;
      currentUser = session.user;
      hideLoginScreen();
      if (first) bbStartDueWatch();
    } else {
      currentUser = null;
      showLoginScreen();
    }
  });
}

function showLoginScreen() {
  document.getElementById('loginScreen').classList.add('visible');
  document.getElementById('appRoot').style.display = 'none';
}
function hideLoginScreen() {
  document.getElementById('loginScreen').classList.remove('visible');
  document.getElementById('appRoot').style.display = 'block';
}

async function doLogin() {
  const input = (document.getElementById('loginEmail')?.value || '').trim();
  const pass  = document.getElementById('loginPass')?.value || '';
  const errEl = document.getElementById('loginError');
  if (!input || !pass) { errEl.textContent = 'กรุณากรอก Username/Email และ Password'; return; }
  setLoginLoading(true);

  let email = input;

  // ถ้าไม่มี @ ให้ค้นหา email จาก username
  if (!input.includes('@')) {
    // ใช้ anon key query user_profiles แบบ bypass RLS ผ่าน service role ไม่ได้
    // แทนด้วยการเก็บ email mapping ใน user_profiles โดยตรง
    const { data, error } = await sb
      .from('user_profiles')
      .select('id, username')
      .eq('username', input.toLowerCase())
      .maybeSingle();

    if (!data) {
      setLoginLoading(false);
      errEl.textContent = 'ไม่พบ Username นี้ในระบบ';
      return;
    }

    // ดึง email จาก auth.users ผ่าน RPC
    const { data: emailData, error: rpcErr } = await sb
      .rpc('get_user_email_by_id', { user_id: data.id });

    if (rpcErr || !emailData) {
      // fallback: ลอง login ด้วย input ตรงๆ
      setLoginLoading(false);
      errEl.textContent = 'ไม่พบ Username นี้ กรุณาใช้ Email แทน';
      return;
    }
    email = emailData;
  }

  const { error } = await sb.auth.signInWithPassword({ email, password: pass });
  setLoginLoading(false);
  if (error) { errEl.textContent = 'Username/Password ไม่ถูกต้อง'; return; }
  errEl.textContent = '';
}
function setLoginLoading(on) {
  const btn = document.getElementById('loginBtn');
  if (btn) btn.disabled = on;
  const btn_text = document.getElementById('loginBtnText');
  if (btn_text) btn_text.textContent = on ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ';
}
async function doLogout() {
  await sb.auth.signOut();
  masterDB = []; locationDB = {}; lotDB = {};
  window._operatorName = '';
}

/** อัปเดต display name ของ user (เก็บใน user_metadata) */
async function setDisplayName(name) {
  if (!name) return;
  const { error } = await sb.auth.updateUser({ data: { display_name: name } });
  if (!error) {
    window._operatorName = name;
    const el = document.getElementById('topbarUser');
    if (el) el.textContent = name;
    showToast(`เปลี่ยนชื่อเป็น "${name}" สำเร็จ`);
  }
}

/* ═══════════════════════════════════════════
   CODE GENERATION
═══════════════════════════════════════════ */
function buildCode(pg, subcat, seq) {
  const n = String(seq).padStart(4, '0');
  if (UNIFIED_CODE) return `${PREFIX}_${UNIFIED_CODE}_${n}`;
  const pfx = WAREHOUSE_CONFIG[pg].prefix;
  return pg === 'raw' ? `${PREFIX}_RM_${subcat}_${n}` : `${PREFIX}_${pfx}_${n}`;
}
function nextSeq(pg, subcat) {
  // UNIFIED_CODE: นับเลขรันรวมทุกคลัง ไม่แยกตาม pg
  const matches = UNIFIED_CODE
    ? masterDB
    : masterDB.filter(m => m.pg === pg && (pg === 'raw' ? m.subcat === subcat : true));
  return matches.length ? Math.max(...matches.map(m => m.seq || 0)) + 1 : 1;
}

/* ═══════════════════════════════════════════
   SUPABASE — DB LAYER
   ทุก call มี error handling และ return result
═══════════════════════════════════════════ */
/* DB functions defined below after dbAdjustStockWithLot */
async function dbUpsertItem(m) {
  // upsert ทั้ง stock และ metadata — stock ถูก update โดย RPC แล้ว แต่ต้อง sync กลับ DB ด้วย
  const payload = {
    code:m.code, name:m.name, pg:m.pg, subcat:m.subcat||'',
    stock:m.stock,           // ← include stock ที่ sync มาจาก RPC
    min_stock:m.min, max_stock:m.max,
    note:locationDB[m.code]||'', seq:m.seq||0,
    is_active:true,          // ← สำคัญ: ป้องกันรายการใหม่หายเพราะถูกกรองด้วย is_active=true
  };
  if (SUPPLIER_FIELDS) {
    payload.supplier_name = m.supplier_name || null;
    if (SUPPLIER_FIELDS === 'days') payload.lead_time_days = m.lead_time_days ?? null;
    if (SUPPLIER_FIELDS === 'date') payload.next_delivery_date = m.next_delivery_date || null;
  }
  // บันทึก spec ถ้าคลังนี้มี hasSpec
  if (WAREHOUSE_CONFIG[m.pg]?.hasSpec) {
    payload.spec = specDB[m.code] || null;
  }
  payload.pay_status   = m.pay_status   || null;
  payload.ship_status  = m.ship_status  || null;
  payload.tracking_url = m.tracking_url || null;
  const { error } = await sb.from('items').upsert(payload, { onConflict:'code' });
  if (error) { console.error('dbUpsertItem:', error.message); return false; }
  return true;
}

async function dbInsertTransaction(rec) {
  const payload = {
    item_code:    rec.code,
    item_name:    rec.item,
    pg:           rec.pg,
    action_type:  rec.type,
    quantity:     rec.qty,
    unit:         '',
    operator_name: rec.name,
    department:   rec.dept,
    lot_sw:       rec.lotSW !== '-' ? rec.lotSW : null,
    lot_supplier: rec.lotSP || null,
    note:         rec.note || '',
    via:          rec.via || 'manual',
    old_stock:    rec.oldStock ?? null,
    new_stock:    rec.newStock ?? null,
  };
  // ข้อ 5: ตรวจสอบ offline
  if (!navigator.onLine) {
    addToOfflineQueue(payload);
    return null;
  }
  const { data, error } = await sb.from('transactions').insert(payload).select('id').single();
  if (error) { console.error('dbInsertTransaction:', error.message); return null; }
  return data?.id ?? null;
}

async function dbLoadTransactionsRaw(pg, beforeDate) {
  let q = sb.from('transactions').select('*').eq('pg', pg);
  if (beforeDate) q = q.lt('created_at', beforeDate);
  const { data, error } = await q.order('created_at', { ascending:false }).limit(1000);
  if (error) { console.error('dbLoadTx:', error.message); return []; }
  return data||[];
}

function mapTxRow(r) {
  return {
    id: r.id,
    time: new Date(r.created_at).toLocaleDateString('th-TH',{day:'2-digit',month:'short',year:'2-digit'}),
    timeDetail: new Date(r.created_at).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'}),
    rawCreatedAt: r.created_at,
    type:r.action_type, typeLabel:ACTION_LABELS[r.action_type]||r.action_type,
    name:r.operator_name||'', dept:r.department||'',
    item:r.item_name, code:r.item_code,
    qty:parseFloat(r.quantity), lotSW:r.lot_sw||'-', lotSP:r.lot_supplier||'',
    pg:r.pg, via:r.via||'manual',
    oldStock:r.old_stock, newStock:r.new_stock,
  };
}

async function dbLoadTransactions(pg) {
  const raw = await dbLoadTransactionsRaw(pg);
  histHasMore[pg] = raw.length === 1000;
  return raw.map(mapTxRow);
}

async function dbDeleteItem(code) {
  // soft delete — ไม่ลบจริง แค่ set is_active = false
  const { error } = await sb.from('items')
    .update({ is_active: false })
    .eq('code', code);
  if (error) { console.error('dbDeleteItem:', error.message); return false; }
  return true;
}

async function dbLoadLotsForItem(code) {
  const { data, error } = await sb.from('lots')
    .select('*').eq('item_code', code).order('lot_sw', { ascending:true });
  if (error) { console.error('dbLoadLots:', error.message); return; }
  lotDB[code] = (data||[]).map(r => ({
    id:r.id, lot_sw:r.lot_sw, lot_supplier:r.lot_supplier||'',
    stock:parseFloat(r.stock)||0, updated_at:r.updated_at,
    expiry_date:r.expiry_date||null, note:r.note||'',
  }));
}

async function dbLoadItems() {
  const supplierCols = SUPPLIER_FIELDS === 'days' ? ',supplier_name,lead_time_days'
                      : SUPPLIER_FIELDS === 'date' ? ',supplier_name,next_delivery_date'
                      : '';
  const cols = 'code,name,pg,subcat,stock,min_stock,max_stock,note,spec,seq,updated_at,pay_status,ship_status,tracking_url' + supplierCols;
  const { data, error } = await sb.from('items')
    .select(cols)
    .eq('is_active', true)   // โหลดเฉพาะที่ยังใช้งานอยู่
    .order('seq', { ascending: true });
  if (error) { console.error('dbLoadItems:', error.message); return false; }
  masterDB = (data || []).map(r => ({
    code:r.code, name:r.name, pg:r.pg||'', subcat:r.subcat||'',
    stock:parseFloat(r.stock)||0, min:parseFloat(r.min_stock)||0,
    max:parseFloat(r.max_stock)||0, seq:r.seq||0, updated_at:r.updated_at,
    supplier_name:r.supplier_name||null,
    lead_time_days:r.lead_time_days??null,
    next_delivery_date:r.next_delivery_date||null,
    pay_status:r.pay_status||null,
    ship_status:r.ship_status||null,
    tracking_url:r.tracking_url||null,
  }));
  (data||[]).forEach(r => {
    if (r.note) locationDB[r.code] = r.note;
    if (r.spec) specDB[r.code] = r.spec;
  });
  return true;
}

/**
 * dbAdjustStockWithLot — RPC เดียวที่ทำทุกอย่างใน 1 DB transaction
 * ─ อัปเดต items.stock และ lots.stock พร้อมกัน ป้องกัน desync
 * ─ บันทึก old_stock / new_stock ใน transactions อัตโนมัติ
 *
 * params:
 *   code    — item code
 *   action  — receive | withdraw | return_good | return_bad
 *   qty     — จำนวน
 *   lotId   — bigint id ของ lot (withdraw/return) หรือ null
 *   lotSW   — date string สำหรับ receive (สร้าง lot ใหม่)
 *   lotSP   — date string lot supplier
 *   name    — item name (ใช้ตอน insert lot ใหม่)
 */
async function dbAdjustStockWithLot(code, action, qty, { lotId=null, lotSW=null, lotSP=null, expiry=null, name='', note=null } = {}) {
  const params = {
    p_code:     code,
    p_action:   action,
    p_qty:      qty,
    p_lot_id:   lotId   || null,
    p_lot_sw:   lotSW   || null,
    p_lot_sp:   (lotSP && lotSP.length > 0) ? lotSP : null,
    p_lot_name: name    || null,
    p_note:     (note && note.length > 0) ? note : null,
  };
  const { data, error } = await sb.rpc('adjust_stock_with_lot', params);
  if (error) {
    console.error('adjust_stock_with_lot RPC:', error.message);
    showToast('เกิดข้อผิดพลาด: ' + error.message, 'err');
    return { ok: false, error: error.message };
  }
  if (!data.ok) {
    if (data.error === 'insufficient_lot_stock' || data.error === 'insufficient_stock') {
      showToast(`สต็อกไม่พอ (มี ${data.available} เหลือ)`, 'err');
    } else if (data.error === 'lot_not_found') {
      showToast('ไม่พบ Lot ที่เลือก กรุณาโหลดใหม่', 'err');
    } else {
      showToast(`เกิดข้อผิดพลาด: ${data.error}`, 'err');
    }
    return data;
  }
  // sync local cache
  const m = masterDB.find(x => x.code === code);
  if (m) m.stock = data.new_stock;
  // sync lot cache ถ้ามี
  if (data.lot_id && lotDB[code]) {
    const lot = lotDB[code].find(l => l.id === data.lot_id);
    if (lot && data.new_lot_stock !== undefined) lot.stock = data.new_lot_stock;
    if (lot && expiry) { lot.expiry_date = expiry; }
    // เพิ่ม lot ใหม่เข้า cache ถ้าเป็น receive
    if (!lot && (action === 'receive' || action === 'return_good') && lotSW) {
      await dbLoadLotsForItem(code);
    }
  }
  // ถ้าเป็น receive + มี expiry → update lots ตรงๆ
  if ((action==='receive'||action==='return_good') && expiry && data.lot_id) {
    await sb.from('lots').update({ expiry_date: expiry }).eq('id', data.lot_id);
  }
  return data;
}

/**
 * dbTransformStockLot — แปรรูป/ปรับสภาพสินค้าในคลังเดียวกัน
 * เบิก Lot ต้นทาง + สร้าง/รวม Lot ใหม่ใน item เดียวกัน แบบ atomic
 *
 * params:
 *   code      — item code (เช่น มะตูม)
 *   fromLotId — bigint id ของ Lot ต้นทาง
 *   qtyOut    — จำนวนที่นำออกจาก Lot ต้นทาง
 *   newLotSW  — date string ของ Lot ใหม่ (YYYY-MM-DD)
 *   qtyIn     — น้ำหนักหลังแปรรูป (เข้า Lot ใหม่)
 *   note      — หมายเหตุ เช่น "อบเพิ่ม 40 องศา"
 */
async function dbTransformStockLot(code, fromLotId, qtyOut, newLotSW, qtyIn, note='') {
  const params = {
    p_code:        code,
    p_from_lot_id: fromLotId,
    p_qty_out:     qtyOut,
    p_new_lot_sw:  newLotSW,
    p_qty_in:      qtyIn,
    p_note:        note || null,
  };
  const { data, error } = await sb.rpc('transform_stock_lot', params);
  if (error) {
    console.error('transform_stock_lot RPC:', error.message);
    showToast('เกิดข้อผิดพลาด: ' + error.message, 'err');
    return { ok:false, error: error.message };
  }
  if (!data.ok) {
    if (data.error === 'insufficient_lot_stock') {
      showToast(`Lot ต้นทางมีไม่พอ (มี ${data.available} เหลือ)`, 'err');
    } else if (data.error === 'from_lot_not_found') {
      showToast('ไม่พบ Lot ต้นทาง กรุณาโหลดใหม่', 'err');
    } else {
      showToast(`เกิดข้อผิดพลาด: ${data.error}`, 'err');
    }
    return data;
  }
  // sync local cache — items
  const m = masterDB.find(x => x.code === code);
  if (m) m.stock = data.new_stock;
  // sync lot cache — Lot ต้นทาง
  if (lotDB[code]) {
    const fromLot = lotDB[code].find(l => l.id === data.from_lot_id);
    if (fromLot) fromLot.stock = data.from_lot_remaining;
    // Lot ใหม่ — อัปเดตหรือเพิ่มเข้า cache
    let newLot = lotDB[code].find(l => l.id === data.new_lot_id);
    if (newLot) {
      newLot.stock = data.new_lot_stock;
    } else {
      lotDB[code].push({
        id: data.new_lot_id, lot_sw: data.new_lot_sw, lot_supplier: note||'',
        stock: data.new_lot_stock, updated_at: new Date().toISOString(), expiry_date: null,
      });
    }
  }
  return data;
}


/* ═══════════════════════════════════════════
   BIN LOCATION — ระบบพิกัดชั้นวาง
═══════════════════════════════════════════ */
let binLocations = []; // cache [{id, zone, row, level, code, label}]

async function dbLoadBinLocations() {
  const { data, error } = await sb.from('bin_locations')
    .select('*').order('code', { ascending: true });
  if (error) { console.error('dbLoadBins:', error.message); return; }
  binLocations = (data || []).sort((a,b) => {
    if (a.zone !== b.zone) return a.zone.localeCompare(b.zone);
    if (a.row  !== b.row)  return a.row.localeCompare(b.row);
    return String(a.level).localeCompare(String(b.level), undefined, {numeric:true});
  });
}

async function dbSaveBinLocation(zone, row, level, label='') {
  const { data, error } = await sb.from('bin_locations')
    .insert({ zone, row, level, label })
    .select().single();
  if (error) { console.error('dbSaveBin:', error.message); return null; }
  binLocations.push(data);
  return data;
}

async function dbAssignBin(itemCode, binCode) {
  locationDB[itemCode] = binCode;
  const m = masterDB.find(x => x.code===itemCode);
  if (m) await dbUpsertItem(m);
}

function buildBinSelectHtml(selectedCode='') {
  if (!binLocations.length) return '<option value="">ยังไม่มีพิกัด — เพิ่มที่หน้า Master</option>';
  const zones = [...new Set(binLocations.map(b=>b.zone))];
  return '<option value="">-- เลือกพิกัด --</option>' +
    zones.map(z => {
      const bins = binLocations.filter(b=>b.zone===z);
      return `<optgroup label="โซน ${z}">${
        bins.map(b=>`<option value="${b.code}" ${b.code===selectedCode?'selected':''}>${b.code}${b.label?' ('+b.label+')':''}</option>`).join('')
      }</optgroup>`;
    }).join('');
}

/* ═══════════════════════════════════════════
   QR INBOUND / OUTBOUND FLOW
═══════════════════════════════════════════ */
/**
 * parseScanCode — แยก QR payload ออกเป็น { type, itemCode, lotSW }
 * รองรับ 2 รูปแบบ:
 *   1. SWBD_RM_PD_0001              → item scan
 *   2. SWBD_RM_PD_0001__LOT__2025-05-19 → lot scan
 */
function parseScanCode(raw) {
  if (raw.includes('__LOT__')) {
    const [itemCode, lotSW] = raw.split('__LOT__');
    return { type: 'lot', itemCode: itemCode.trim(), lotSW: lotSW.trim() };
  }
  return { type: 'item', itemCode: raw.trim(), lotSW: '' };
}

/**
 * handleScanResult — เรียกเมื่อสแกน QR ได้ ทั้งจากกล้องและ QR sidebar
 * ถ้าสแกนได้ lot QR → autofill ทั้ง item และ lot date ในฟอร์ม
 */
function handleScanResult(raw, pg) {
  const parsed = parseScanCode(raw);
  const m = masterDB.find(x => x.code === parsed.itemCode);
  if (!m) return { found: false };

  // autofill item
  const di = document.getElementById(pg+'-idisplay');
  const iv = document.getElementById(pg+'-ival');
  if (di) di.value = m.name;
  if (iv) iv.value = m.name;

  // autofill lot date ถ้าเป็น lot QR
  if (parsed.type === 'lot' && parsed.lotSW) {
    const sw = document.getElementById(pg+'-lotsw');
    if (sw) sw.value = parsed.lotSW;
    // autofill lot picker
    const pickerList = document.getElementById(pg+'-lot-picker-list');
    if (pickerList && (WAREHOUSE_CONFIG[pg]?.hasLot)) {
      buildLotPickerHtml(m.code, pg).then(html => {
        pickerList.innerHTML = html;
        const action = txState[pg]?.action;
        if (action==='withdraw'||action==='return_good'||action==='return_bad') {
          const first = pickerList.querySelector('.lot-select-item');
          if (first) pickLot(first, pg, first.dataset.lot);
        }
      });
    }
  }

  // autofill location
  if (locationDB[m.code]) {
    const locEl = document.getElementById(pg+'-loc');
    if (locEl) locEl.value = locationDB[m.code];
  }

  return { found: true, item: m, lotSW: parsed.lotSW };
}


function validateForm(pg, skipLot = false) {
  const errors = [];
  const name = (document.getElementById(pg+'-name')?.value||'').trim();
  const item = document.getElementById(pg+'-ival')?.value || document.getElementById(pg+'-idisplay')?.value?.trim() || '';
  const qty  = parseFloat(document.getElementById(pg+'-qty')?.value||0);
  const deptEl = document.querySelector('#'+pg+'-dept .sel');
  const cfg  = WAREHOUSE_CONFIG[pg];
  const action = txState[pg].action;

  if (!name)   errors.push('กรุณาระบุชื่อผู้ทำรายการ');
  if (!item)   errors.push('กรุณาเลือกรายการ');
  if (!qty || qty <= 0) errors.push('กรุณาระบุจำนวนที่มากกว่า 0');
  if (!deptEl) errors.push('กรุณาเลือกแผนก');

  // stock check for withdraw
  if (!skipLot && (action === 'withdraw') && item) {
    const mi = masterDB.find(m => m.name===item);
    if (mi && qty > mi.stock) errors.push(`สต็อกไม่พอ (มี ${mi.stock} เหลือ)`);
  }

  // lot SW ไม่บังคับ — user เลือกเองได้

  return errors;
}

function showValidationErrors(errors) {
  if (!errors.length) return;
  showToast(errors[0], 'err');
}

/* ═══════════════════════════════════════════
   HELPERS
═══════════════════════════════════════════ */
function pad2(n) { return String(n).padStart(2,'0'); }
function timeNow() { const d=new Date(); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; }
function dateToday() {
  const d=new Date();
  const m=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
  return `${d.getDate()} ${m[d.getMonth()]} ${d.getFullYear()+543}`;
}
function stockStatus(m) {
  if (m.min<=0 && m.max<=0) return 'ok';
  if (m.stock<=0) return 'out';
  if (m.stock<=m.min) return 'low';
  return 'ok';
}
function getAlertItems(pg, group) {
  return masterDB.filter(m => {
    if (pg && m.pg!==pg) return false;
    if (group && ALERT_GROUPS) {
      const g = ALERT_GROUPS[group];
      if (!g || !g.includes(m.pg)) return false;
    }
    if (m.min <= 0) return false;           // ไม่นับถ้าไม่ได้ตั้ง Min
    return m.stock <= m.min;                 // ต่ำกว่าหรือเท่ากับ Min (ตรงกับสถานะ "ต่ำ" และปุ่มแจ้งเตือนในหน้า Master)
  });
}
/* ═══════════════════════════════════════════
   HISTORY EDIT/DELETE — เฉพาะ admin/manager
═══════════════════════════════════════════ */
function canEditHistory() {
  const role = window._operatorRole || '';
  return role === 'admin' || role === 'manager' || role === 'warehouse';
}

/** แก้ไขวันที่ทำรายการ — เฉพาะ admin/warehouse เท่านั้น */
function canEditDate() {
  const role = window._operatorRole || '';
  return role === 'admin' || role === 'warehouse';
}

/** จัดการ Master (เพิ่ม/แก้ไข/ลบสินค้า, ตั้งค่า Min/Max) — เฉพาะ admin/warehouse */
function canManageMaster() {
  const role = window._operatorRole || '';
  return role === 'admin' || role === 'warehouse';
}

/**
 * applyStockDelta — เรียก RPC ปรับสต็อกตาม action/qty/lot
 * ใช้ทั้งตอน "ย้อนผลเดิม" (กลับด้าน action) และ "ใช้ค่าใหม่"
 * คืนค่า { ok, ... } จาก dbAdjustStockWithLot
 */
async function applyStockDelta(code, type, qty, lotSW, name) {
  if (type === 'return_bad' || !qty) return { ok: true, skipped: true };
  let lotId = null;
  if (lotSW && lotSW !== '-') {
    if (!lotDB[code]) await dbLoadLotsForItem(code);
    const cached = (lotDB[code]||[]).find(l => l.lot_sw === lotSW);
    if (cached) lotId = cached.id;
  }
  return await dbAdjustStockWithLot(code, type, qty, {
    lotId,
    lotSW: (type==='receive'||type==='return_good') && lotSW && lotSW!=='-' ? lotSW : null,
    name,
  });
}

/** การกระทำตรงข้าม สำหรับ "ย้อนผลเดิม" */
function oppositeAction(type) {
  if (type === 'receive' || type === 'return_good') return 'withdraw';
  if (type === 'withdraw') return 'return_good';
  return null; // return_bad — ไม่กระทบสต็อก
}

function openEditTxById(id, pg) {
  const rec = (txState[pg]?.records||[]).find(x=>x.id==id);
  if (!rec) { showToast('ไม่พบรายการ','err'); return; }
  openEditTx(rec, pg);
}

function openEditTx(rec, pg) {
  if (!canEditHistory()) return;
  const cfg = WAREHOUSE_CONFIG[pg];
  document.getElementById('editTxId').value = rec.id;
  document.getElementById('editTxPg').value = pg;
  document.getElementById('editTxOrigJson').value = JSON.stringify(rec);
  document.getElementById('editTxItem').textContent = `${rec.item} (${rec.code})`;
  document.getElementById('editTxType').value = rec.type;
  document.getElementById('editTxQty').value = rec.qty;
  document.getElementById('editTxName').value = rec.name;
  document.getElementById('editTxNote').value = rec.note || '';

  // วันที่ทำรายการ — แก้ได้เฉพาะ admin
  const dateRow = document.getElementById('editTxDateRow');
  const dateInput = document.getElementById('editTxDate');
  if (canEditDate()) {
    dateRow.style.display = 'block';
    // rec.rawCreatedAt เป็น ISO string จาก DB — แปลงเป็น local datetime-local format
    if (rec.rawCreatedAt) {
      const d = new Date(rec.rawCreatedAt);
      const pad = n => String(n).padStart(2,'0');
      const localStr = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
      dateInput.value = localStr;
    } else {
      dateInput.value = '';
    }
  } else {
    dateRow.style.display = 'none';
    dateInput.value = '';
  }

  // แผนก
  const deptSel = document.getElementById('editTxDept');
  deptSel.innerHTML = (cfg.depts||[]).map(d=>`<option value="${d}" ${d===rec.dept?'selected':''}>${d}</option>`).join('');

  // Lot row — แสดงเฉพาะคลังที่มี lot
  const lotRow = document.getElementById('editTxLotRow');
  if (cfg.hasLot) {
    lotRow.style.display = 'grid';
    buildEditTxLotOptions(rec, pg);
  } else {
    lotRow.style.display = 'none';
  }

  onEditTxTypeChange();
  document.getElementById('editTxModal').classList.add('show');
}

async function buildEditTxLotOptions(rec, pg) {
  const sel = document.getElementById('editTxLot');
  sel.innerHTML = `<option value="">กำลังโหลด...</option>`;
  await dbLoadLotsForItem(rec.code);
  const lots = (lotDB[rec.code]||[]).slice().sort((a,b)=>new Date(a.lot_sw)-new Date(b.lot_sw));
  let opts = `<option value="">-- ไม่ระบุ Lot --</option>`;
  opts += lots.map(l=>{
    const dateStr = new Date(l.lot_sw).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'numeric'});
    const sel_ = l.lot_sw===rec.lotSW ? 'selected':'';
    return `<option value="${l.lot_sw}" ${sel_}>${dateStr} — คงเหลือ ${l.stock.toLocaleString()}</option>`;
  }).join('');
  // ถ้า lot เดิมของรายการนี้ไม่อยู่ใน list (เช่น lot ถูกใช้หมดแล้ว) ให้เพิ่มเข้าไปด้วย
  if (rec.lotSW && rec.lotSW!=='-' && !lots.find(l=>l.lot_sw===rec.lotSW)) {
    const dateStr = new Date(rec.lotSW).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'numeric'});
    opts += `<option value="${rec.lotSW}" selected>${dateStr} (Lot เดิม)</option>`;
  }
  sel.innerHTML = opts;
}

function onEditTxTypeChange() {
  const type = document.getElementById('editTxType').value;
  const dateWrap = document.getElementById('editTxLotDateWrap');
  // สำหรับ receive — เลือกวันที่ Lot ใหม่แทน dropdown lot ที่มีอยู่
  if (type === 'receive') {
    dateWrap.style.display = 'block';
    const sel = document.getElementById('editTxLot');
    const dateInput = document.getElementById('editTxLotDate');
    if (sel.value) dateInput.value = sel.value;
  } else {
    dateWrap.style.display = 'none';
  }
}

async function saveEditTx() {
  if (!canEditHistory()) return;
  const id    = document.getElementById('editTxId').value;
  const pg    = document.getElementById('editTxPg').value;
  const orig  = JSON.parse(document.getElementById('editTxOrigJson').value);
  const cfg   = WAREHOUSE_CONFIG[pg];

  const newType = document.getElementById('editTxType').value;
  const newQty  = parseFloat(document.getElementById('editTxQty').value);
  const newName = (document.getElementById('editTxName').value||'').trim();
  const newDept = document.getElementById('editTxDept').value;
  const newNote = document.getElementById('editTxNote').value||'';
  let   newLotSW = cfg.hasLot ? (document.getElementById('editTxLot').value || '') : '';
  if (cfg.hasLot && newType==='receive') {
    const lotDate = document.getElementById('editTxLotDate').value;
    if (lotDate) newLotSW = lotDate;
  }

  if (!newName) { showToast('กรุณาระบุชื่อผู้ทำรายการ','err'); return; }
  if (!newQty || newQty<=0) { showToast('กรุณาระบุจำนวนที่มากกว่า 0','err'); return; }

  setLoading('editTxSaveBtn', true, 'กำลังบันทึก...');

  const mi = masterDB.find(m => m.code === orig.code);
  let finalOldStock = orig.oldStock;
  let finalNewStock = orig.newStock;

  if (mi) {
    // ── 1) ย้อนผลเดิมกลับ ──
    const revertType = oppositeAction(orig.type);
    if (revertType) {
      const revertRes = await applyStockDelta(orig.code, revertType, orig.qty, orig.lotSW, orig.item);
      if (!revertRes.ok) { setLoading('editTxSaveBtn', false); return; }
    }
    // ── 2) ใช้ค่าใหม่กับสต็อกปัจจุบัน ──
    const applyType = newType;
    if (applyType !== 'return_bad') {
      const applyRes = await applyStockDelta(orig.code, applyType, newQty, newLotSW || null, newName);
      if (!applyRes.ok) {
        // rollback การย้อนผล ถ้าใช้ค่าใหม่ไม่สำเร็จ (เช่นสต็อกไม่พอ) — กลับไปใช้ action เดิม
        if (revertType) await applyStockDelta(orig.code, orig.type, orig.qty, orig.lotSW, orig.item);
        setLoading('editTxSaveBtn', false);
        return;
      }
      finalOldStock = mi.stock - (applyType==='withdraw' ? -newQty : newQty);
      finalNewStock = mi.stock;
    } else {
      finalOldStock = mi.stock;
      finalNewStock = mi.stock;
    }
    await dbUpsertItem(mi);
  }

  // ── 3) อัปเดตแถว transaction ──
  const updatePayload = {
    action_type:  newType,
    quantity:     newQty,
    operator_name:newName,
    department:   newDept,
    lot_sw:       (newLotSW && newLotSW!=='-') ? newLotSW : null,
    note:         newNote,
    old_stock:    finalOldStock,
    new_stock:    finalNewStock,
  };
  // วันที่ทำรายการ — แก้ได้เฉพาะ admin
  if (canEditDate()) {
    const dateVal = document.getElementById('editTxDate')?.value;
    if (dateVal) {
      const d = new Date(dateVal); // local time → JS Date handles tz conversion on toISOString
      if (!isNaN(d.getTime())) updatePayload.created_at = d.toISOString();
    }
  }
  const { error } = await sb.from('transactions').update(updatePayload).eq('id', id);

  setLoading('editTxSaveBtn', false);
  if (error) { showToast('บันทึกไม่สำเร็จ: '+error.message,'err'); return; }

  // ── 4) sync local cache ──
  const r = txState[pg].records.find(x=>x.id==id);
  if (r) {
    r.type=newType; r.typeLabel=ACTION_LABELS[newType];
    r.qty=newQty; r.name=newName; r.dept=newDept; r.note=newNote;
    r.lotSW=(newLotSW&&newLotSW!=='-')?newLotSW:'-';
    r.oldStock=finalOldStock; r.newStock=finalNewStock;
    if (updatePayload.created_at) {
      r.rawCreatedAt = updatePayload.created_at;
      const d = new Date(updatePayload.created_at);
      r.time = d.toLocaleDateString('th-TH',{day:'2-digit',month:'short',year:'2-digit'});
      r.timeDetail = d.toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'});
    }
  }

  closeModal('editTxModal');
  checkAlerts();
  // ถ้าแก้วันที่ ลำดับการเรียงอาจเปลี่ยน — เรียง records ใหม่
  if (updatePayload.created_at) {
    txState[pg].records.sort((a,b)=> new Date(b.rawCreatedAt) - new Date(a.rawCreatedAt));
  }
  renderHistory(pg);
  if (curPage==='master') renderMasterContent();
  showToast('แก้ไขรายการสำเร็จ');
}

async function deleteTx(id, pg) {
  if (!canEditHistory()) return;
  if (!confirm('ลบรายการนี้และย้อนผลสต็อกที่เกิดจากรายการนี้?')) return;

  const r = txState[pg].records.find(x=>x.id==id);
  if (!r) return;

  const mi = masterDB.find(m => m.code === r.code);
  if (mi) {
    const revertType = oppositeAction(r.type);
    if (revertType) {
      const revertRes = await applyStockDelta(r.code, revertType, r.qty, r.lotSW, r.item);
      if (!revertRes.ok) return;
    }
    await dbUpsertItem(mi);
  }

  const { error } = await sb.from('transactions').delete().eq('id', id);
  if (error) { showToast('ลบไม่สำเร็จ: '+error.message,'err'); return; }

  txState[pg].records = txState[pg].records.filter(x=>x.id!=id);
  checkAlerts();
  renderHistory(pg);
  if (curPage==='master') renderMasterContent();
  showToast('ลบรายการสำเร็จ');
}

function checkAlerts() {
  const alerts = getAlertItems(null);
  const total  = alerts.length + (typeof bbDueCache !== 'undefined' ? bbDueCache.length : 0);
  // อัปเดต dot และ count
  const dot = document.getElementById('alertDot');
  if (dot) dot.style.display = total ? 'block' : 'none';
  const cnt = document.getElementById('alertCount');
  if (cnt) { cnt.textContent = total||''; cnt.style.display = total?'flex':'none'; }
  // อัปเดต alert bar ถ้ามี
  const bar = document.getElementById('alertBar');
  if (bar) {
    if (alerts.length) {
      bar.style.display = 'flex';
      const names = alerts.slice(0,5).map(m=>m.name).join(', ');
      const more  = alerts.length > 5 ? ` และอีก ${alerts.length-5} รายการ` : '';
      const barText = document.getElementById('alertBarText');
      if (barText) barText.textContent = `สต็อกต่ำ ${alerts.length} รายการ: ${names}${more}`;
    } else {
      bar.style.display = 'none';
    }
  }
}

// กดรายการในกระดิ่ง → ไปหน้า Master กรองคลังนั้นและค้นหาด้วยชื่อสินค้า
// (หน้าคลังรายคลังไม่มีในเมนูแล้ว จึงไม่ใช้ switchPage(m.pg))
function alertJump(code) {
  document.getElementById('alertPanelWrap')?.classList.remove('show');
  const m = masterDB.find(x => x.code === code);
  masterCatFilter = m ? m.pg : 'all';
  switchPage('master');
  const q = document.getElementById('masterSearch');
  if (q) q.value = m ? m.name : code;
  if (typeof buildCatTabs === 'function') buildCatTabs();
  renderMasterContent();
}

// เรียงตามความเร่งด่วน: หมดก่อน แล้วตามสัดส่วน stock/min จากน้อยไปมาก
function alertSort(list) {
  const ratio = m => m.stock <= 0 ? -1 : (m.min > 0 ? m.stock / m.min : 1);
  return list.slice().sort((a, b) => ratio(a) - ratio(b) || String(a.name).localeCompare(String(b.name), 'th'));
}

function renderAlertList(alerts) {
  if (!alerts.length) {
    return '<div style="padding:16px;text-align:center;font-size:12px;color:var(--ink3)"><i class="ti ti-check" style="font-size:20px;display:block;margin-bottom:8px;opacity:.5"></i>ไม่มีรายการ</div>';
  }
  const sorted = alertSort(alerts);
  return sorted.map(m => {
    const cfg = WAREHOUSE_CONFIG[m.pg];
    const pct = m.max > 0 ? Math.min(100, Math.round(m.stock/m.max*100)) : 0;
    const cls = m.stock <= 0 ? 'fill-out' : 'fill-low';
    const leadInfo = SUPPLIER_FIELDS === 'days' && m.lead_time_days
      ? 'Lead '+m.lead_time_days+' วัน'
      : SUPPLIER_FIELDS === 'date' && m.next_delivery_date
      ? 'ส่งของ '+new Date(m.next_delivery_date).toLocaleDateString('th-TH',{day:'2-digit',month:'short',year:'2-digit'})
      : '';
    const supplierLine = (m.supplier_name || leadInfo)
      ? `<div style="font-size:10px;color:var(--ink3);margin-top:1px">${m.supplier_name ? 'ผจห. '+m.supplier_name : ''}${m.supplier_name && leadInfo ? ' · ' : ''}${leadInfo}</div>`
      : '';
    return `<div style="padding:9px 14px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:10px;cursor:pointer" onclick="alertJump('${m.code}')">
      <div style="flex:1;min-width:0">
        <div style="font-size:12px;font-weight:500;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${m.name}</div>
        <div style="font-size:10px;color:var(--ink3);margin-top:1px">${cfg?.label||m.pg} · Min ${m.min}${m.max > m.stock ? ` · ควรเติม ~${Math.round((m.max - m.stock)*100)/100}${m.unit ? ' ' + m.unit : ''}` : ''}</div>
        ${supplierLine}
        <div class="stock-bar" style="width:100%;margin-top:4px"><div class="stock-bar-fill ${cls}" style="width:${pct}%"></div></div>
      </div>
      <div style="text-align:right;flex-shrink:0">
        <div style="font-size:14px;font-weight:600;color:${m.stock<=0?'var(--red)':'var(--warn)'}">${m.stock}</div>
        <div style="font-size:9px;color:var(--ink4)">${m.stock<=0?'หมด':'ต่ำ'}</div>
      </div>
    </div>`;
  }).join('');
}

function toggleAlertPanel() {
  const wrap = document.getElementById('alertPanelWrap');
  if (!wrap) return;
  if (wrap.classList.contains('show')) {
    wrap.classList.remove('show');
  } else {
    openAlertPanel();
  }
}

function openAlertPanel(tab) {
  const panel = document.getElementById('alertPanel');
  if (!panel) return;

  if (ALERT_GROUPS) {
    // โหมดรวมทุกเรื่อง (Tea House): สต็อกต่ำทุกคลัง + ใบยืม Booth ครบกำหนด เรียงตามความเร่งด่วน
    const valid = ['all','purchase','withdraw','booth','other'];
    window._alertTab = valid.includes(tab) ? tab : (valid.includes(window._alertTab) ? window._alertTab : 'all');
    const cur = window._alertTab;
    const grouped = new Set(Object.values(ALERT_GROUPS).flat());
    const stock = getAlertItems(null);
    const inTab = {
      purchase: stock.filter(m => (ALERT_GROUPS.purchase || []).includes(m.pg)),
      withdraw: stock.filter(m => (ALERT_GROUPS.withdraw || []).includes(m.pg)),
      other:    stock.filter(m => !grouped.has(m.pg)),
    };
    const due = typeof bbDueCache !== 'undefined' ? bbDueCache : [];
    const chips = [
      ['all','ทั้งหมด', stock.length + due.length],
      ['booth','ยืม-คืน', due.length],
      ['purchase','สั่งซื้อ', inTab.purchase.length],
      ['withdraw','เบิก', inTab.withdraw.length],
      ['other','คลังอื่น', inTab.other.length],
    ].filter(c => c[0] === 'all' || c[2] > 0 || c[0] === cur);
    const chipsHtml = `<div style="display:flex;gap:5px;flex-wrap:wrap;padding:8px 10px;border-bottom:1px solid var(--line)">` + chips.map(([k, label, n]) => {
      const on = k === cur;
      return `<span onclick="openAlertPanel('${k}')" style="cursor:pointer;font-size:10px;padding:3px 9px;border-radius:12px;border:0.5px solid ${on?'var(--ink)':'var(--line)'};background:${on?'var(--ink)':'transparent'};color:${on?'#fff':'var(--ink3)'}">${label} ${n}</span>`;
    }).join('') + `</div>`;

    const todayStr = bbTodayStr();
    const dueHtml = due.map(b => {
      const n = Math.round((new Date(todayStr) - new Date(b.return_due)) / 86400000);
      const tag = n > 0 ? `<span style="color:var(--red);font-weight:600">เกินกำหนด ${n} วัน</span>` : `<span style="color:#7a5900;font-weight:600">ครบกำหนดวันนี้</span>`;
      const secs = [['active','partial'].includes(b.store_status) ? 'อุปกรณ์สโตว์' : '', ['active','partial'].includes(b.product_status) ? 'สินค้า' : ''].filter(Boolean).join(' + ');
      return `<div style="padding:9px 14px;border-bottom:1px solid var(--line);cursor:pointer" onclick="bbDueOpen(${b.id})">
        <div style="font-size:12px;font-weight:500;color:var(--ink)">${bbEsc(b.title)}</div>
        <div style="font-size:10px;color:var(--ink3);margin-top:2px">${tag} · ผู้ยืม ${bbEsc(b.borrower_name || '—')} · รอคืน: ${secs}</div>
      </div>`;
    }).join('');
    const head = (t, n) => `<div style="padding:6px 14px;font-size:10px;font-weight:600;color:var(--ink3);background:var(--s2);border-bottom:1px solid var(--line)">${t} (${n})</div>`;

    let body = '';
    if (cur === 'booth') {
      body = due.length ? dueHtml : renderAlertList([]);
    } else if (cur === 'all') {
      const out = alertSort(stock).filter(m => m.stock <= 0);
      const low = alertSort(stock).filter(m => m.stock > 0);
      if (due.length) body += head('ยืม-คืน ครบกำหนด', due.length) + dueHtml;
      if (out.length) body += head('หมดแล้ว', out.length) + renderAlertList(out);
      if (low.length) body += head('ใกล้หมด / ต่ำกว่า Min', low.length) + renderAlertList(low);
      if (!body) body = renderAlertList([]);
    } else {
      body = renderAlertList(inTab[cur] || []);
    }
    panel.innerHTML = chipsHtml + `<div>${body}</div>`;
  } else {
    // โหมดเดิม — แจ้งเตือนรวมทุกคลัง
    const alerts = getAlertItems(null);
    panel.innerHTML = renderAlertList(alerts);
  }

  const wrap = document.getElementById('alertPanelWrap');
  if (!wrap) return;
  wrap.classList.add('show');
}

function showToast(msg, type='ok') {
  const bg = type==='ok' ? '#2d6a4f' : '#7a2020';
  const icon = type==='ok' ? 'circle-check' : 'alert-circle';
  const t = document.createElement('div');
  t.style.cssText = `position:fixed;bottom:20px;right:20px;background:${bg};color:#fff;padding:11px 16px;border-radius:9px;font-size:12px;z-index:9999;display:flex;align-items:center;gap:8px;box-shadow:0 4px 16px rgba(0,0,0,.2);max-width:320px;animation:fadeIn .2s`;
  t.innerHTML = `<i class="ti ti-${icon}" style="font-size:16px;flex-shrink:0"></i><span>${msg}</span>`;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

function setLoading(btnId, on, loadingText='กำลังบันทึก...') {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  btn.disabled = on;
  btn.dataset.origText = btn.dataset.origText || btn.innerHTML;
  btn.innerHTML = on
    ? `<i class="ti ti-loader" style="animation:spin 1s linear infinite"></i> ${loadingText}`
    : btn.dataset.origText;
}

function closeModal(id) { document.getElementById(id)?.classList.remove('show'); }

/* ═══════════════════════════════════════════
   BATCH — localStorage persistence
═══════════════════════════════════════════ */
function saveBatchLS() {
  try { localStorage.setItem('swbd_batch_v2', JSON.stringify(batchDB)); } catch(e){}
}
function loadBatchLS() {
  try {
    const s = localStorage.getItem('swbd_batch_v2');
    if (s) { const b=JSON.parse(s); WAREHOUSE_PAGES.forEach(pg=>{if(b[pg])batchDB[pg]=b[pg];}); }
  } catch(e){}
}

/* ═══════════════════════════════════════════
   NAVIGATION
═══════════════════════════════════════════ */
function switchPage(p) {
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.querySelector(`[data-page="${p}"]`)?.classList.add('active');
  // รวมทุกหน้าเพื่อให้ซ่อนครบ
  const alertGroupPages = ALERT_GROUPS ? Object.keys(ALERT_GROUPS).map(g=>'alert-'+g) : [];
  ['master', ...WAREHOUSE_PAGES, 'stockcount', 'dashboard', ...alertGroupPages].forEach(pg => {
    const el = document.getElementById('page-'+pg);
    if (el) el.className = pg===p ? 'page-visible' : 'page-hidden';
  });
  curPage = p;
  if (p==='master') {
    renderMasterPage();
  } else if (p.startsWith('alert-')) {
    renderAlertGroupPage(p.replace('alert-',''));
  } else {
    renderWarehousePage(p);
    dbLoadTransactions(p).then(recs => {
      txState[p].records = recs;
      renderHistory(p);
    });
  }
}

/* ═══════════════════════════════════════════
   WAREHOUSE PAGE
═══════════════════════════════════════════ */
function renderWarehousePage(pg) {
  const cfg = WAREHOUSE_CONFIG[pg];
  const div = document.getElementById('page-'+pg);
  if (!div) return;

  div.innerHTML = `
    <div class="page-header">
      <div><div class="page-title">${cfg.label}</div>
        <div class="page-sub">รับเข้า · เบิก · คืนดี · คืนเสีย</div></div>
      <div class="page-actions">
        <button class="btn btn-sm" onclick="exportTransactionsCsv('${pg}')" title="Export ประวัติรายการ">
          <i class="ti ti-table-export"></i> Export</button>
        <button class="cam-btn" onclick="openCamera('${pg}')">
          <i class="ti ti-camera"></i> กล้อง</button>
        <button class="qr-btn" onclick="openQR('${pg}')">
          <i class="ti ti-qrcode"></i> QR</button>
      </div>
    </div>
    <div class="wh-layout">
      <div class="wh-left">
        <div class="card">
          <div class="card-title">
            <div class="card-title-left">
              <span id="${pg}-ftitle">รับเข้า — ${cfg.label}</span>
              <span class="badge badge-receive" id="${pg}-fbadge">รับเข้า</span>
            </div>
          </div>
          <div id="${pg}-fbody"></div>
        </div>
        <div class="card" id="${pg}-batch-card" style="display:none">
          <div class="card-title" style="color:var(--grn)">
            <div class="card-title-left">
              <i class="ti ti-list-check"></i> รายการที่เพิ่มไว้
              <span class="mcount" id="${pg}-batch-count">0</span>
            </div>
            <button class="btn btn-sm" onclick="clearBatch('${pg}')">ล้าง</button>
          </div>
          <div id="${pg}-batch-list"></div>
          <div style="margin-top:10px;display:flex;gap:6px;justify-content:flex-end">
            <button class="btn btn-primary" id="${pg}-batch-submit-btn" onclick="submitBatch('${pg}')">
              <i class="ti ti-device-floppy"></i> บันทึกทั้งหมด
            </button>
          </div>
        </div>
      </div>
      <div class="wh-right">
        <div class="card">
          <div class="card-title">
            <div class="card-title-left">
              ประวัติรายการ <span class="mcount" id="${pg}-hcount">0</span>
            </div>
            <div style="display:flex;align-items:center;gap:8px">
              <div style="position:relative">
                <i class="ti ti-search" style="position:absolute;left:8px;top:50%;transform:translateY(-50%);font-size:13px;color:var(--ink4);pointer-events:none"></i>
                <input class="fi" id="${pg}-hist-search" type="text" placeholder="ค้นหาชื่อ/รหัส..." 
                  style="padding:5px 10px 5px 28px;font-size:11px;width:160px;height:30px"
                  oninput="filterHistory('${pg}')">
              </div>
              <button class="btn btn-sm" style="padding:4px 8px;font-size:11px" onclick="clearHistSearch('${pg}')" title="ล้างการค้นหา"><i class="ti ti-x"></i></button>
            </div>
          </div>
          <div class="hist-wrap">
            <table class="hist-table">
              <thead><tr>
                <th>วันที่</th><th>ประเภท</th><th>ผู้ทำรายการ</th>
                <th>แผนก</th><th>รายการ</th><th>รหัส</th><th>จำนวน</th>
                ${cfg.hasLot ? '<th>Lot SW</th>' : ''}
                ${cfg.lotSupplier ? '<th>Lot Supplier</th>' : ''}
                ${canEditHistory() ? '<th></th>' : ''}
              </tr></thead>
              <tbody id="${pg}-hbody">
                <tr><td colspan="${(cfg.hasLot?(cfg.lotSupplier?9:8):7)+(canEditHistory()?1:0)}">
                  <div class="empty">
                    <i class="ti ti-notes"></i>
                    <div class="empty-text">ยังไม่มีรายการ</div>
                  </div>
                </td></tr>
              </tbody>
            </table>
          </div>
          <div class="hist-pager" id="${pg}-hpager"></div>
        </div>
      </div>
    </div>`;

  renderForm(pg);
  renderHistory(pg);
  renderBatchCard(pg);
}

/* ── FORM ── */
function renderForm(pg) {
  const cfg    = WAREHOUSE_CONFIG[pg];
  const action = txState[pg].action;
  const isRecv = action === 'receive';
  const isRB   = action === 'return_bad';
  const body   = document.getElementById(pg+'-fbody');
  if (!body) return;

  const t = document.getElementById(pg+'-ftitle');
  const b = document.getElementById(pg+'-fbadge');
  if (t) t.textContent = `${ACTION_LABELS[action]} — ${cfg.label}`;
  if (b) { b.textContent=ACTION_LABELS[action]; b.className='badge '+ACTION_BADGE[action]; }

  if (action === 'transform_lot') { renderTransformForm(pg); return; }

  const deptOpts = cfg.depts.map(d =>
    `<label class="radio-opt" onclick="selRadio(this,'${pg}-dept')"><input type="radio"> ${d}</label>`
  ).join('');

  let h = '';
  if (isRB) h += `<div class="info-bar warn"><i class="ti ti-info-circle"></i> บันทึกในประวัติ — ไม่หักสต็อก</div>`;

  h += `<div class="action-select-wrap">
    <span class="action-select-label">ประเภท</span>
    <select class="action-select" id="${pg}-action-sel" onchange="switchAction('${pg}',this.value)">
      ${Object.entries(ACTION_LABELS).filter(([v])=>v!=='transform_lot'||cfg.hasLot).map(([v,l])=>`<option value="${v}" ${action===v?'selected':''}>${l}</option>`).join('')}
    </select>
    <i class="ti ti-chevron-down action-select-icon"></i>
  </div>`;

  h += `<div class="form-grid">
    <div class="fg">
      <label class="fl">ผู้ทำรายการ <span class="req">*</span></label>
      <input class="fi" id="${pg}-name" placeholder="ชื่อ-นามสกุล"
        autocomplete="name">
    </div>
    <div class="fg">
      <label class="fl">แผนก <span class="req">*</span></label>
      <div class="radio-grp" id="${pg}-dept">${deptOpts}</div>
    </div>
  </div><div class="divider"></div>`;

  h += `<div class="form-grid">
    <div class="fg form-full">
      <label class="fl">รายการ <span class="req">*</span></label>
      <div class="item-wrap">
        <input class="item-input" id="${pg}-idisplay" placeholder="พิมพ์เพื่อค้นหา"
          oninput="ddFilter('${pg}',this.value)" onfocus="ddShow('${pg}')"
          autocomplete="off">
        <button class="item-btn" onclick="ddToggle('${pg}')">
          <i class="ti ti-chevron-down"></i>
        </button>
        <div class="dd" id="${pg}-dd" style="display:none">
          <div class="dd-search">
            <input id="${pg}-dds" placeholder="ค้นหา..."
              oninput="ddListFilter('${pg}',this.value)">
          </div>
          <div id="${pg}-ddl"></div>
        </div>
      </div>
      <input type="hidden" id="${pg}-ival">
    </div>
    <div class="fg">
      <label class="fl">จำนวน <span class="req">*</span></label>
      <input class="fi" id="${pg}-qty" type="number" min="0.01" step="0.01"
        placeholder="0.00" inputmode="decimal">
    </div>
  </div>`;

  // Lot fields
  if (cfg.hasLot) {
    h += '<div class="divider"></div>';
    // ถ้ามี lotSubcats: ซ่อน lot section ไว้ก่อน รอ selItem() toggle
    const lotSectionStyle = cfg.lotSubcats?.length ? 'display:none' : '';
    h += `<div id="${pg}-lot-section" style="${lotSectionStyle}">`;
    if (!isRecv && (WAREHOUSE_CONFIG[pg]?.hasLot)) {
      // เบิก/คืน raw, finish และ matcha: แสดง lot picker
      h += `<div class="fg">
        <label class="fl">Lot Sawanbondin</label>
        <input class="fi" id="${pg}-lotsw" type="date">
        <div class="fhint">เลือก Lot ที่ต้องการเบิก/คืน</div>
      </div>
      <div class="lot-select-wrap" id="${pg}-lot-picker">
        <div class="lot-select-label">
          <i class="ti ti-stack" style="font-size:10px"></i> Lot ที่มีอยู่
        </div>
        <div id="${pg}-lot-picker-list">
          <div class="lot-empty">เลือกรายการก่อนเพื่อดู Lot</div>
        </div>
      </div>`;
    } else if (cfg.lotSupplier) {
      h += `<div class="lot-pair">
        <div class="fg">
          <label class="fl">Lot Sawanbondin</label>
          <input class="fi" id="${pg}-lotsw" type="date">
          <div class="fhint">วันที่รับเข้า Sawanbondin</div>
        </div>
        <div class="fg">
          <label class="fl">Lot Supplier</label>
          <input class="fi" id="${pg}-lotsp" type="date">
          <div class="fhint">วันที่ผลิตของ Supplier</div>
        </div>
      </div>`;
      // เพิ่มช่องวันหมดอายุสำหรับคลังที่มี hasExpiry
      if (cfg.hasExpiry) {
        h += `<div class="lot-single" style="margin-top:8px">
          <div class="fg">
            <label class="fl">วันหมดอายุ</label>
            <input class="fi" id="${pg}-expiry" type="date">
            <div class="fhint">ไม่บังคับกรอก</div>
          </div>
        </div>`;
      }
    } else {
      h += `<div class="lot-single">
        <div class="fg">
          <label class="fl">Lot Sawanbondin</label>
          <input class="fi" id="${pg}-lotsw" type="date">
        </div>
      </div>`;
    }
    h += '</div>'; // end #pg-lot-section
    // placeholder สำหรับแสดง stock เมื่อ item ไม่มี lot (เฉพาะ pg ที่มี lotSubcats)
    if (cfg.lotSubcats?.length) {
      h += `<div id="${pg}-no-lot-stock" style="display:none;margin-top:10px"></div>`;
    }
  }

  if (isRecv && cfg.rawFields) {
    h += `<div class="divider"></div>
    <div class="form-grid-3">
      <div class="fg"><label class="fl">สายพันธุ์</label>
        <input class="fi" id="${pg}-variety" placeholder="เช่น อัสสัม"></div>
      <div class="fg"><label class="fl">แหล่งที่มา</label>
        <input class="fi" id="${pg}-origin" placeholder="เช่น เชียงราย"></div>
      <div class="fg"><label class="fl">กระบวนการผลิต</label>
        <input class="fi" id="${pg}-process" placeholder="เช่น คั่ว, หมัก"></div>
    </div>
    <div class="fg" style="margin-top:10px">
      <label class="fl">มีการปรับปรุงอะไรมาบ้าง</label>
      <textarea class="fta" id="${pg}-improve" placeholder="ระบุการปรับปรุง..."></textarea>
    </div>`;
  } else {
    h += `<div class="fg" style="margin-top:10px">
      <label class="fl">${isRB?'สาเหตุการคืนเสีย':'หมายเหตุ'}</label>
      <textarea class="fta" id="${pg}-note"
        placeholder="${isRB?'ระบุสาเหตุ...':'หมายเหตุเพิ่มเติม...'}"></textarea>
    </div>`;
    if(cfg?.hasSpec && action==='receive'){
      h += `<div class="fg" style="margin-top:10px">
        <label class="fl"><i class="ti ti-file-description" style="font-size:11px"></i> สเปกอุปกรณ์</label>
        <textarea class="fta" id="${pg}-spec" rows="4"
          placeholder="รายละเอียดและคุณสมบัติของอุปกรณ์..."></textarea>
        <div class="fhint">จะอัปเดตข้อมูลสเปกในหน้า Master ด้วย</div>
      </div>`;
    }
  }

  // ข้อ 3: location ใช้ได้ทุก action (เพื่อดู/แก้ไข) แต่ save เฉพาะ receive
  {
    const locVal = '';
    const binOpts = binLocations.length
      ? binLocations.map(b=>`<option value="${b.code}">${b.code}${b.label?' — '+b.label:''}</option>`).join('')
      : '';
    h += `<div class="fg" style="margin-top:10px">
      <label class="fl"><i class="ti ti-map-pin" style="font-size:11px"></i> สถานที่จัดเก็บ</label>
      <select class="fi" id="${pg}-loc-select" style="padding:7px 9px" onchange="syncLocFromSelect('${pg}')">
        <option value="">-- เลือกพิกัด --</option>
        ${binOpts}
      </select>
      <input type="hidden" id="${pg}-loc">
    </div>`;
  }

  h += `<div class="form-actions">
    <button class="btn" onclick="resetForm('${pg}')">
      <i class="ti ti-refresh"></i> ล้าง</button>
    <button class="btn" onclick="addToBatch('${pg}')"
      style="border-color:var(--acc-mid);color:var(--acc)">
      <i class="ti ti-circle-plus"></i> เพิ่มในรายการ</button>
    <button class="btn btn-primary" id="${pg}-submit-btn" onclick="submitF('${pg}')">
      <i class="ti ti-device-floppy"></i> บันทึกทันที</button>
  </div>`;

  body.innerHTML = h;
  buildDDList(pg, '');
  // autofill ชื่อและแผนกจาก login
  if(window._operatorName){
    const nameEl=document.getElementById(pg+'-name');
    if(nameEl&&!nameEl.value)nameEl.value=window._operatorName;
  }
  // autofill แผนก
  if(window._operatorDept){
    setTimeout(()=>{
      document.querySelectorAll('#'+pg+'-dept .radio-opt').forEach(o=>{
        if(o.textContent.trim()===window._operatorDept){
          o.classList.add('sel');
        }
      });
    },50);
  }
}

/* ── TRANSFORM / แปรรูป FORM ── */
function renderTransformForm(pg) {
  const cfg  = WAREHOUSE_CONFIG[pg];
  const body = document.getElementById(pg+'-fbody');
  if (!body) return;

  let h = `<div class="info-bar" style="background:var(--acc-bg);color:var(--acc);border-color:var(--acc-mid)">
    <i class="ti ti-recycle"></i> แปรรูป/ปรับสภาพ — เบิก Lot เดิมออก แล้วสร้าง Lot ใหม่เข้าในสินค้าเดิม
  </div>`;

  // เลือกสินค้า
  h += `<div class="form-grid">
    <div class="fg form-full">
      <label class="fl">รายการ <span class="req">*</span></label>
      <div class="item-wrap">
        <input class="item-input" id="${pg}-tf-idisplay" placeholder="พิมพ์เพื่อค้นหา"
          oninput="ddFilter('${pg}',this.value,true)" onfocus="ddShow('${pg}')"
          autocomplete="off">
        <button class="item-btn" onclick="ddToggle('${pg}')">
          <i class="ti ti-chevron-down"></i>
        </button>
        <div class="dd" id="${pg}-dd" style="display:none">
          <div class="dd-search">
            <input id="${pg}-dds" placeholder="ค้นหา..."
              oninput="ddListFilter('${pg}',this.value,true)">
          </div>
          <div id="${pg}-ddl"></div>
        </div>
      </div>
      <input type="hidden" id="${pg}-tf-ival">
    </div>
  </div><div class="divider"></div>`;

  // Lot ต้นทาง
  h += `<div class="form-grid">
    <div class="fg form-full">
      <label class="fl">Lot ต้นทาง <span class="req">*</span></label>
      <select class="fi" id="${pg}-tf-fromlot" onchange="onTransformLotChange('${pg}')">
        <option value="">-- เลือกรายการก่อน --</option>
      </select>
      <div class="fhint">เฉพาะ Lot ที่มียอดคงเหลือมากกว่า 0</div>
    </div>
  </div>`;

  // จำนวนที่นำไปแปรรูป + น้ำหนักหลังแปรรูป
  h += `<div class="form-grid">
    <div class="fg">
      <label class="fl">จำนวนที่นำไปแปรรูป <span class="req">*</span></label>
      <input class="fi" id="${pg}-tf-qtyout" type="number" min="0.01" step="0.01"
        placeholder="0.00" inputmode="decimal">
      <div class="fhint" id="${pg}-tf-avail"></div>
    </div>
    <div class="fg">
      <label class="fl">น้ำหนักหลังแปรรูป <span class="req">*</span></label>
      <input class="fi" id="${pg}-tf-qtyin" type="number" min="0.01" step="0.01"
        placeholder="0.00" inputmode="decimal">
      <div class="fhint">น้ำหนักจริงหลังอบ/แปรรูป (อาจไม่เท่าเดิม)</div>
    </div>
  </div><div class="divider"></div>`;

  // Lot ใหม่
  h += `<div class="form-grid">
    <div class="fg">
      <label class="fl">วันที่ Lot ใหม่ <span class="req">*</span></label>
      <input class="fi" id="${pg}-tf-newlot" type="date">
      <div class="fhint">ถ้าตรงกับ Lot เดิม จะรวมยอดเข้าด้วยกัน</div>
    </div>
    <div class="fg">
      <label class="fl">หมายเหตุ Lot ใหม่</label>
      <input class="fi" id="${pg}-tf-note" placeholder="เช่น อบเพิ่ม 40 องศา">
    </div>
  </div>`;

  // สรุปยอด
  h += `<div class="info-bar" id="${pg}-tf-summary" style="display:none"></div>`;

  h += `<div class="form-actions">
    <button class="btn" onclick="resetForm('${pg}')">
      <i class="ti ti-refresh"></i> ล้าง</button>
    <button class="btn btn-primary" id="${pg}-tf-submit-btn" onclick="submitTransform('${pg}')">
      <i class="ti ti-device-floppy"></i> บันทึกแปรรูป</button>
  </div>`;

  body.innerHTML = h;
  buildDDList(pg, '', true);

  // bind live summary update
  ['${pg}-tf-qtyout','${pg}-tf-qtyin'.replace('${pg}',pg)].forEach(()=>{});
  [pg+'-tf-qtyout', pg+'-tf-qtyin'].forEach(id=>{
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', ()=>updateTransformSummary(pg));
  });
}

// เมื่อเลือกสินค้าจาก dropdown ในโหมดแปรรูป — โหลด Lot ของสินค้านั้น
async function onTransformItemSelect(pg, code, name) {
  document.getElementById(pg+'-tf-ival').value = code;
  document.getElementById(pg+'-tf-idisplay').value = name;
  const sel = document.getElementById(pg+'-tf-fromlot');
  sel.innerHTML = `<option value="">กำลังโหลด Lot...</option>`;
  if (!lotDB[code]) await dbLoadLotsForItem(code);
  const lots = (lotDB[code]||[]).filter(l=>l.stock>0).sort((a,b)=>a.lot_sw.localeCompare(b.lot_sw));
  if (!lots.length) {
    sel.innerHTML = `<option value="">-- ไม่มี Lot ที่มียอดคงเหลือ --</option>`;
    return;
  }
  sel.innerHTML = `<option value="">-- เลือก Lot --</option>` +
    lots.map(l=>{
      const dateStr = new Date(l.lot_sw).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'numeric'});
      const supStr  = l.lot_supplier ? ` (${l.lot_supplier})` : '';
      return `<option value="${l.id}" data-stock="${l.stock}" data-sw="${l.lot_sw}">${dateStr}${supStr} — คงเหลือ ${l.stock.toLocaleString()}</option>`;
    }).join('');
  document.getElementById(pg+'-tf-avail').textContent = '';
  updateTransformSummary(pg);
}

function onTransformLotChange(pg) {
  const sel = document.getElementById(pg+'-tf-fromlot');
  const opt = sel.options[sel.selectedIndex];
  const avail = opt?.dataset?.stock;
  const hint = document.getElementById(pg+'-tf-avail');
  if (avail) hint.textContent = `คงเหลือใน Lot นี้: ${parseFloat(avail).toLocaleString()}`;
  else hint.textContent = '';
  updateTransformSummary(pg);
}

function updateTransformSummary(pg) {
  const m = masterDB.find(x=>x.code===document.getElementById(pg+'-tf-ival')?.value);
  const sel = document.getElementById(pg+'-tf-fromlot');
  const opt = sel?.options[sel.selectedIndex];
  const qtyOut = parseFloat(document.getElementById(pg+'-tf-qtyout')?.value)||0;
  const qtyIn  = parseFloat(document.getElementById(pg+'-tf-qtyin')?.value)||0;
  const box = document.getElementById(pg+'-tf-summary');
  if (!m || !opt?.value) { box.style.display='none'; return; }
  const newTotal = m.stock - qtyOut + qtyIn;
  box.style.display = '';
  box.innerHTML = `<i class="ti ti-calculator"></i> ยอดรวม "${m.name}": ${m.stock.toLocaleString()} − ${qtyOut.toLocaleString()} + ${qtyIn.toLocaleString()} = <strong>${newTotal.toLocaleString()}</strong>`;
}

async function submitTransform(pg) {
  const code   = document.getElementById(pg+'-tf-ival')?.value;
  const itemEl = document.getElementById(pg+'-tf-idisplay');
  const name   = itemEl?.value || '';
  const sel    = document.getElementById(pg+'-tf-fromlot');
  const fromLotId = sel?.value;
  const fromOpt   = sel?.options[sel.selectedIndex];
  const qtyOut = parseFloat(document.getElementById(pg+'-tf-qtyout')?.value);
  const qtyIn  = parseFloat(document.getElementById(pg+'-tf-qtyin')?.value);
  const newLotSW = document.getElementById(pg+'-tf-newlot')?.value;
  const note     = (document.getElementById(pg+'-tf-note')?.value||'').trim();
  const opName   = window._operatorName || '';
  const opDept   = window._operatorDept || '';

  if (!code) { showToast('กรุณาเลือกรายการ','err'); return; }
  if (!fromLotId) { showToast('กรุณาเลือก Lot ต้นทาง','err'); return; }
  if (!qtyOut || qtyOut<=0) { showToast('กรุณาระบุจำนวนที่นำไปแปรรูป','err'); return; }
  if (!qtyIn || qtyIn<=0) { showToast('กรุณาระบุน้ำหนักหลังแปรรูป','err'); return; }
  if (!newLotSW) { showToast('กรุณาระบุวันที่ Lot ใหม่','err'); return; }

  const avail = parseFloat(fromOpt?.dataset?.stock)||0;
  if (qtyOut > avail) { showToast(`Lot ต้นทางมีไม่พอ (มี ${avail.toLocaleString()} เหลือ)`,'err'); return; }

  const btn = document.getElementById(pg+'-tf-submit-btn');
  setLoading(pg+'-tf-submit-btn', true, 'กำลังบันทึก...');

  const fromLotSW = fromOpt?.dataset?.sw || '';
  const fromDateStr = fromLotSW ? new Date(fromLotSW).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'numeric'}) : '';
  const newDateStr  = new Date(newLotSW).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'numeric'});

  const result = await dbTransformStockLot(code, parseInt(fromLotId), qtyOut, newLotSW, qtyIn, note);
  setLoading(pg+'-tf-submit-btn', false);
  if (!result.ok) return;

  // บันทึก transaction 2 รายการ — transform_out / transform_in
  const baseTx = { item_code:code, item_name:name, pg, operator_name:opName, department:opDept, via:'manual' };
  await dbInsertTransaction({
    ...baseTx, action_type:'transform_out', quantity:qtyOut,
    lot_sw:fromLotSW, note:`แปรรูปออก → Lot ${newDateStr}${note?' ('+note+')':''}`,
    old_stock:result.old_stock, new_stock:result.new_stock,
  });
  await dbInsertTransaction({
    ...baseTx, action_type:'transform_in', quantity:qtyIn,
    lot_sw:newLotSW, note:`แปรรูปเข้า ← Lot ${fromDateStr}${note?' — '+note:''}`,
    old_stock:result.old_stock, new_stock:result.new_stock,
  });

  showToast(`แปรรูปสำเร็จ — Lot ${fromDateStr} → Lot ${newDateStr}`);
  checkAlerts();
  if (curPage===pg) {
    const recs = await dbLoadTransactions(pg);
    if (recs) txState[pg].records = recs;
    renderWarehousePage(pg);
    renderHistory(pg,1);
  }
}


function switchAction(pg, action) {
  const sv = {
    name: document.getElementById(pg+'-name')?.value||'',
    ival: document.getElementById(pg+'-ival')?.value||'',
    idisp: document.getElementById(pg+'-idisplay')?.value||'',
    qty:  document.getElementById(pg+'-qty')?.value||'',
    dept: document.querySelector('#'+pg+'-dept .sel')?.textContent?.trim()||'',
  };
  txState[pg].action = action;
  renderForm(pg);
  if (sv.name)  { const el=document.getElementById(pg+'-name');     if(el)el.value=sv.name; }
  if (sv.ival)  { const iv=document.getElementById(pg+'-ival');     if(iv)iv.value=sv.ival; }
  if (sv.idisp) { const di=document.getElementById(pg+'-idisplay'); if(di)di.value=sv.idisp; }
  if (sv.qty)   { const qe=document.getElementById(pg+'-qty');      if(qe)qe.value=sv.qty; }
  if (sv.dept)  {
    document.querySelectorAll('#'+pg+'-dept .radio-opt').forEach(o=>{
      if (o.textContent.trim()===sv.dept) o.classList.add('sel');
    });
  }
  // ── ถ้ามีรายการที่เลือกอยู่แล้ว → toggle lot section + โหลด Lot picker + auto-select ──
  if (sv.ival) {
    const m = masterDB.find(x=>x.code===sv.ival || x.name===sv.idisp);
    // toggle lot section ตาม itemHasLot
    const lotSection = document.getElementById(pg+'-lot-section');
    if (lotSection) lotSection.style.display = (m && itemHasLot(m)) ? '' : 'none';

    const pickerList = document.getElementById(pg+'-lot-picker-list');
    if (m && pickerList && itemHasLot(m) && (action==='withdraw'||action==='return_good'||action==='return_bad')) {
      buildLotPickerHtml(m.code, pg).then(html => {
        pickerList.innerHTML = html;
        const first = pickerList.querySelector('.lot-select-item');
        if (first) pickLot(first, pg, first.dataset.lot);
      });
    }

    // แสดง stock ปัจจุบันเมื่อ item ไม่มี lot
    const noLotStockEl = document.getElementById(pg+'-no-lot-stock');
    if (noLotStockEl && m) {
      const isWithdraw = action==='withdraw'||action==='return_good'||action==='return_bad';
      if (!itemHasLot(m) && isWithdraw) {
        const stockColor = m.stock <= 0 ? 'var(--red)' : m.min > 0 && m.stock <= m.min ? 'var(--warn)' : 'var(--green,#16a34a)';
        noLotStockEl.innerHTML = `<div style="background:var(--s2);border:1px solid var(--line);border-radius:var(--r);padding:10px 14px;display:flex;align-items:center;justify-content:space-between">
          <span style="font-size:12px;color:var(--ink3)"><i class="ti ti-package" style="margin-right:4px"></i>ยอดคงเหลือปัจจุบัน</span>
          <span style="font-size:16px;font-weight:700;color:${stockColor}">${m.stock.toLocaleString()} ${m.unit||''}</span>
        </div>`;
        noLotStockEl.style.display = '';
      } else {
        noLotStockEl.style.display = 'none';
        noLotStockEl.innerHTML = '';
      }
    }
  }
}
function resetForm(pg) {
  const a = txState[pg].action;
  renderWarehousePage(pg); txState[pg].action=a; renderForm(pg);
}

/* ── DROPDOWN ── */
function buildDDList(pg, filter, isTransform=false) {
  const l = document.getElementById(pg+'-ddl');
  if (!l) return;
  const filt  = filter.toLowerCase();
  const items = masterDB.filter(m => m.pg===pg && m.name.toLowerCase().includes(filt));
  if (!items.length) {
    l.innerHTML = '<div style="padding:10px;text-align:center;font-size:12px;color:var(--ink3)">ไม่พบรายการ</div>';
    return;
  }
  const groups = {};
  items.forEach(m => { const g=m.subcat||'-'; if(!groups[g])groups[g]=[]; groups[g].push(m); });
  let h = '';
  for (const [grp, grpItems] of Object.entries(groups)) {
    if (grp!=='-') h += `<div class="dd-grp-label">${grp}</div>`;
    grpItems.forEach(m => {
      const es = m.name.replace(/'/g,"\\'");
      h += `<div class="dd-item" onclick="${isTransform?`selTransformItem('${pg}','${es}','${m.code}')`:`selItem('${pg}','${es}','${m.code}')`}">
        <span>${m.name}</span><span class="dd-code">${m.code}</span>
      </div>`;
    });
  }
  l.innerHTML = h;
}
function ddFilter(pg,v,isTransform=false){ buildDDList(pg,v,isTransform); document.getElementById(pg+'-dd').style.display='block'; if(!isTransform){const iv=document.getElementById(pg+'-ival');if(iv)iv.value='';} }
function ddListFilter(pg,v,isTransform=false){ buildDDList(pg,v,isTransform); }
function ddShow(pg)        { const idispId=document.getElementById(pg+'-tf-idisplay')?pg+'-tf-idisplay':pg+'-idisplay'; const isTransform=idispId.includes('-tf-'); buildDDList(pg,document.getElementById(idispId)?.value||'',isTransform); document.getElementById(pg+'-dd').style.display='block'; }
function ddToggle(pg)      { const d=document.getElementById(pg+'-dd'); if(!d)return; d.style.display=d.style.display==='none'?'block':'none'; if(d.style.display==='block')ddShow(pg); }
function selTransformItem(pg, item, code) {
  document.getElementById(pg+'-tf-idisplay').value = item;
  document.getElementById(pg+'-tf-ival').value = code;
  document.getElementById(pg+'-dd').style.display='none';
  onTransformItemSelect(pg, code, item);
}
function selItem(pg, item, code) {
  const di=document.getElementById(pg+'-idisplay');
  const iv=document.getElementById(pg+'-ival');
  const dd=document.getElementById(pg+'-dd');
  if(di)di.value=item; if(iv)iv.value=item; if(dd)dd.style.display='none';
  // ค้นหาด้วย code ก่อน (แม่นยำกว่า) แล้วค่อย fallback เป็นชื่อ+คลัง
  const m = code
    ? masterDB.find(x=>x.code===code)
    : masterDB.find(x=>x.name===item&&x.pg===pg);
  if(m&&locationDB[m.code]){
    const locEl=document.getElementById(pg+'-loc');if(locEl)locEl.value=locationDB[m.code];
    const sel=document.getElementById(pg+'-loc-select');
    if(sel){const opt=[...sel.options].find(o=>o.value===locationDB[m.code]);sel.value=opt?locationDB[m.code]:'';}
  }
  // toggle lot section ตาม itemHasLot
  const lotSection = document.getElementById(pg+'-lot-section');
  if (lotSection) lotSection.style.display = (m && itemHasLot(m)) ? '' : 'none';

  const pickerList=document.getElementById(pg+'-lot-picker-list');
  if(m && pickerList && itemHasLot(m)) {
    pickerList.innerHTML='<div class="lot-empty"><i class="ti ti-loader" style="animation:spin .8s linear infinite"></i> โหลด Lot...</div>';
    buildLotPickerHtml(m.code,pg).then(html=>{
      pickerList.innerHTML=html;
      // ── auto-select Lot แรก (FIFO เก่าสุด) สำหรับ เบิก/คืน ──
      const action = txState[pg]?.action;
      if (action==='withdraw'||action==='return_good'||action==='return_bad') {
        const first = pickerList.querySelector('.lot-select-item');
        if (first) pickLot(first, pg, first.dataset.lot);
      }
    });
  }

  // แสดง stock ปัจจุบันสำหรับ item ที่ไม่มี lot (เฉพาะ action เบิก/คืน)
  const noLotStockEl = document.getElementById(pg+'-no-lot-stock');
  if (noLotStockEl) {
    const action = txState[pg]?.action;
    const isWithdraw = action==='withdraw'||action==='return_good'||action==='return_bad';
    if (m && !itemHasLot(m) && isWithdraw) {
      const stockColor = m.stock <= 0 ? 'var(--red)' : m.min > 0 && m.stock <= m.min ? 'var(--warn)' : 'var(--green,#16a34a)';
      noLotStockEl.innerHTML = `<div style="background:var(--s2);border:1px solid var(--line);border-radius:var(--r);padding:10px 14px;display:flex;align-items:center;justify-content:space-between">
        <span style="font-size:12px;color:var(--ink3)"><i class="ti ti-package" style="margin-right:4px"></i>ยอดคงเหลือปัจจุบัน</span>
        <span style="font-size:16px;font-weight:700;color:${stockColor}">${m.stock.toLocaleString()} ${m.unit||''}</span>
      </div>`;
      noLotStockEl.style.display = '';
    } else {
      noLotStockEl.style.display = 'none';
      noLotStockEl.innerHTML = '';
    }
  }
}
document.addEventListener('click', e => {
  WAREHOUSE_PAGES.forEach(pg=>{
    const dd=document.getElementById(pg+'-dd');
    const inp=document.getElementById(pg+'-idisplay');
    if(dd&&inp&&!dd.contains(e.target)&&e.target!==inp&&!e.target.closest('.item-btn'))
      dd.style.display='none';
  });
});
function selRadio(el,gid){
  document.querySelectorAll('#'+gid+' .radio-opt').forEach(o=>o.classList.remove('sel'));
  el.classList.add('sel');
}

/* ── LOT PICKER ── */
async function buildLotPickerHtml(code, pg) {
  await dbLoadLotsForItem(code);
  // ข้อ 3: เรียงเก่าก่อน (FIFO) · ข้อ 4: ซ่อน lot หมด
  const lots = (lotDB[code]||[])
    .filter(l => l.stock > 0)
    .sort((a,b) => new Date(a.lot_sw) - new Date(b.lot_sw));
  if(!lots.length) return '<div class="lot-empty">ไม่มี Lot ที่มีสต็อกเหลืออยู่</div>';
  return lots.map(l=>{
    const sw = l.lot_sw ? new Date(l.lot_sw).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'2-digit'}) : '?';
    const sp = l.lot_supplier ? new Date(l.lot_supplier).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'2-digit'}) : '';
    const ex = l.expiry_date ? new Date(l.expiry_date).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'2-digit'}) : '';
    const isExpired = l.expiry_date && new Date(l.expiry_date) < new Date();
    return `<div class="lot-select-item${isExpired?' lot-expired':''}" onclick="pickLot(this,'${pg}','${l.lot_sw}')" data-lot="${l.lot_sw}">
      <div style="flex:1;min-width:0">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span class="lot-date">${sw}</span>
          ${sp?`<span style="font-size:10px;color:var(--ink3)">Sup: ${sp}</span>`:''}
          ${ex?`<span style="font-size:10px;color:${isExpired?'var(--red)':'var(--ink4)'}">หมดอายุ: ${ex}</span>`:''}
        </div>
      </div>
      <span class="lot-sel-stock">คงเหลือ ${l.stock}</span>
    </div>`;
  }).join('');
}
function pickLot(el,pg,lotSW){
  el.closest('.lot-select-wrap').querySelectorAll('.lot-select-item').forEach(x=>x.classList.remove('active'));
  el.classList.add('active');
  const sw=document.getElementById(pg+'-lotsw'); if(sw)sw.value=lotSW;
}

/* ── SUBMIT SINGLE ── */
async function submitF(pg) {
  const errors = validateForm(pg);
  if (errors.length) { showValidationErrors(errors); return; }

  const cfg    = WAREHOUSE_CONFIG[pg];
  const name   = document.getElementById(pg+'-name').value.trim();
  const itemName = document.getElementById(pg+'-ival')?.value||document.getElementById(pg+'-idisplay')?.value?.trim()||'';
  const qty    = parseFloat(document.getElementById(pg+'-qty').value);
  const lotSW  = cfg.hasLot ? (document.getElementById(pg+'-lotsw')?.value||'') : '';
  const lotSP  = cfg.lotSupplier ? (document.getElementById(pg+'-lotsp')?.value||'') : '';
  const expiry = cfg.hasExpiry ? (document.getElementById(pg+'-expiry')?.value||'') : '';
  const note   = document.getElementById(pg+'-note')?.value||document.getElementById(pg+'-improve')?.value||'';
  // ข้อ 1: ดึง loc จาก select ก่อน ถ้าไม่มีค่อยดึงจาก free-text input
  const locSelectVal = (document.getElementById(pg+'-loc-select')?.value||'').trim();
  const locInputVal  = (document.getElementById(pg+'-loc')?.value||'').trim();
  const loc = locSelectVal || locInputVal;
  const action = txState[pg].action;
  const dept   = document.querySelector('#'+pg+'-dept .sel').textContent.trim();

  setLoading(pg+'-submit-btn', true);
  // ค้นหาด้วย pg + ชื่อ เพื่อให้ตรงคลัง (ไม่ข้ามคลัง)
  const mi   = masterDB.find(m=>m.name===itemName && m.pg===pg);
  const item = itemName;
  const code = mi ? mi.code : '-';

  let rpcResult = { ok: true, new_stock: mi?.stock };
  if (mi) {
    // ── RPC เดียวจัดการ items.stock + lots.stock พร้อมกัน ──
    if (action !== 'return_bad') {
      // หา lotId จาก lotDB cache ถ้าเป็นการเบิก/คืน
      let lotId = null;
      if ((WAREHOUSE_CONFIG[pg]?.hasLot) && lotSW && (action==='withdraw'||action==='return_good')) {
        const cached = (lotDB[code]||[]).find(l=>l.lot_sw===lotSW);
        if (cached) lotId = cached.id;
      }
      rpcResult = await dbAdjustStockWithLot(code, action, qty, {
        lotId,
        lotSW: (cfg.hasLot && lotSW && lotSW.length > 0) ? lotSW : null,
        lotSP: (lotSP && lotSP.length > 0) ? lotSP : null,
        expiry: (expiry && expiry.length > 0) ? expiry : null,
        name: item,
        note: (pg==='raw' && action==='receive') ? note : null,
      });
      if (!rpcResult.ok) { setLoading(pg+'-submit-btn', false); return; }
      // sync stock ใน memory จาก RPC result ก่อน upsert
      if (rpcResult.new_stock !== undefined) mi.stock = rpcResult.new_stock;
    }
    if (action==='receive' && loc) locationDB[code] = loc;
    // บันทึก spec ถ้าเป็นคลังอุปกรณ์และเป็นการรับเข้า
    if (action==='receive' && cfg?.hasSpec) {
      const spec=(document.getElementById(pg+'-spec')?.value||'').trim();
      if(spec) specDB[code]=spec;
    }
    await dbUpsertItem(mi);  // ตอนนี้ mi.stock เป็นค่าถูกต้องแล้ว
  }

  if (true) {
    const rec={
      time:dateToday(), timeDetail:timeNow(), type:action, typeLabel:ACTION_LABELS[action],
      name, dept, item, code, qty,
      lotSW:lotSW||'-', lotSP, note, pg, via:'manual',
      oldStock: rpcResult.ok ? (rpcResult.new_stock - (action==='receive'||action==='return_good' ? qty : -qty)) : null,
      newStock:  rpcResult.ok ? rpcResult.new_stock : null,
    };
    txState[pg].records.unshift(rec);
    rec.id = await dbInsertTransaction(rec);
    checkAlerts();
    renderHistory(pg);
    // อัปเดตตัวเลขใน Master ถ้ากำลังดูอยู่
    if (curPage === 'master') renderMasterContent();
    const a=action; resetForm(pg); txState[pg].action=a;
    showToast(`"${item}" ${qty} — ${ACTION_LABELS[action]}`);
  }
  setLoading(pg+'-submit-btn', false);
}

/* ── BATCH ── */
function addToBatch(pg) {
  const errors = validateForm(pg, true);
  if (errors.length) { showValidationErrors(errors); return; }
  const cfg    = WAREHOUSE_CONFIG[pg];
  const item   = document.getElementById(pg+'-ival')?.value||document.getElementById(pg+'-idisplay')?.value?.trim()||'';
  const qty    = parseFloat(document.getElementById(pg+'-qty').value);
  const lotSW  = cfg.hasLot?(document.getElementById(pg+'-lotsw')?.value||''):'';
  const lotSP  = cfg.lotSupplier?(document.getElementById(pg+'-lotsp')?.value||''):'';
  const note   = document.getElementById(pg+'-note')?.value||document.getElementById(pg+'-improve')?.value||'';
  // ข้อ 1: ดึง loc จาก select ก่อน ถ้าไม่มีค่อยดึงจาก free-text input
  const locSelectVal = (document.getElementById(pg+'-loc-select')?.value||'').trim();
  const locInputVal  = (document.getElementById(pg+'-loc')?.value||'').trim();
  const loc = locSelectVal || locInputVal;
  const action = txState[pg].action;
  // ค้นหาด้วย pg + ชื่อ ให้ตรงคลัง
  const mi     = masterDB.find(m=>m.name===item && m.pg===pg);
  batchDB[pg].push({item,code:mi?mi.code:'-',qty,lotSW,lotSP,note,loc,action,typeLabel:ACTION_LABELS[action]});
  saveBatchLS(); renderBatchCard(pg);
  const di=document.getElementById(pg+'-idisplay');if(di)di.value='';
  const iv=document.getElementById(pg+'-ival');if(iv)iv.value='';
  const qe=document.getElementById(pg+'-qty');if(qe)qe.value='';
}
function removeBatchRow(pg,idx){ batchDB[pg].splice(idx,1); saveBatchLS(); renderBatchCard(pg); }
function clearBatch(pg){ batchDB[pg]=[]; saveBatchLS(); renderBatchCard(pg); }
function renderBatchCard(pg){
  const card=document.getElementById(pg+'-batch-card');
  const list=document.getElementById(pg+'-batch-list');
  const cnt=document.getElementById(pg+'-batch-count');
  if(!card||!list) return;
  const rows=batchDB[pg]||[];
  if(!rows.length){card.style.display='none';return;}
  card.style.display='block';
  if(cnt)cnt.textContent=rows.length;
  list.innerHTML=rows.map((r,i)=>`<div class="batch-row">
    <div class="batch-row-name">${r.item}</div>
    <div class="batch-row-meta">${r.typeLabel} · ${r.qty}${r.lotSW&&r.lotSW!=='-'?' · '+r.lotSW:''}</div>
    <button class="batch-row-del" onclick="removeBatchRow('${pg}',${i})"><i class="ti ti-x"></i></button>
  </div>`).join('');
}
async function submitBatch(pg){
  const rows=batchDB[pg];
  if(!rows.length){alert('ยังไม่มีรายการ');return;}
  const name=(document.getElementById(pg+'-name')?.value||'').trim();
  const deptEl=document.querySelector('#'+pg+'-dept .sel');
  if(!name){showToast('กรุณาระบุชื่อผู้ทำรายการ','err');return;}
  if(!deptEl){showToast('กรุณาเลือกแผนก','err');return;}
  const dept=deptEl.textContent.trim();
  setLoading(pg+'-batch-submit-btn',true,'กำลังบันทึก...');
  for(const r of rows){
    const mi=masterDB.find(m=>m.name===r.item);
    const code=mi?mi.code:r.code;
    if(mi){
      // ── RPC เดียว: items.stock + lots.stock พร้อมกัน ──
      if(r.action!=='return_bad'){
        let lotId=null;
        if((WAREHOUSE_CONFIG[pg]?.hasLot)&&r.lotSW&&(r.action==='withdraw'||r.action==='return_good')){
          const cached=(lotDB[code]||[]).find(l=>l.lot_sw===r.lotSW);
          if(cached)lotId=cached.id;
        }
        const cfg_r = WAREHOUSE_CONFIG[pg];
        const res=await dbAdjustStockWithLot(code,r.action,r.qty,{
          lotId,
          lotSW:(cfg_r.hasLot && r.lotSW && r.lotSW!=='-') ? r.lotSW : null,
          lotSP:(r.lotSP && r.lotSP.length > 0) ? r.lotSP : null,
          name:r.item,
          note: (pg==='raw' && r.action==='receive') ? (r.note||null) : null,
        });
        if(!res.ok)continue;
        // sync stock จาก RPC result
        if(res.new_stock !== undefined) mi.stock = res.new_stock;
      }
      if(r.action==='receive'&&r.loc)locationDB[code]=r.loc;
      await dbUpsertItem(mi);
    }
    const rec={time:dateToday(),timeDetail:timeNow(),type:r.action,typeLabel:r.typeLabel,name,dept,item:r.item,code,qty:r.qty,lotSW:r.lotSW||'-',lotSP:r.lotSP||'',note:r.note||'',pg,via:'batch'};
    txState[pg].records.unshift(rec);
    rec.id = await dbInsertTransaction(rec);
  }
  checkAlerts(); renderHistory(pg);
  if(curPage==='master') renderMasterContent();
  const n=rows.length;
  batchDB[pg]=[]; saveBatchLS(); renderBatchCard(pg);
  setLoading(pg+'-batch-submit-btn',false);
  showToast(`บันทึก <strong>${n}</strong> รายการสำเร็จ`);
}

const HIST_PAGE_SIZE = 20;
const histPageState = {}; // { pg: currentPage }
const histHasMore = {};    // { pg: bool }
const histSearchState = {}; // { pg: searchText }

function filterHistory(pg) {
  const q = (document.getElementById(pg+'-hist-search')?.value||'').trim();
  histSearchState[pg] = q;
  histPageState[pg] = 1;
  renderHistory(pg, 1);
}

function clearHistSearch(pg) {
  const el = document.getElementById(pg+'-hist-search');
  if (el) el.value = '';
  histSearchState[pg] = '';
  histPageState[pg] = 1;
  renderHistory(pg, 1);
}

async function loadMoreHistory(pg){
  const recs = txState[pg].records;
  const oldest = recs[recs.length-1];
  if (!oldest) return;
  const olderRaw = await dbLoadTransactionsRaw(pg, oldest.rawCreatedAt);
  if (!olderRaw.length) { histHasMore[pg] = false; renderHistory(pg); return; }
  histHasMore[pg] = olderRaw.length === 1000;
  txState[pg].records = recs.concat(olderRaw.map(mapTxRow));
  // ไปหน้าแรกของชุดข้อมูลที่โหลดเพิ่ม
  const newTotalPages = Math.max(1, Math.ceil(txState[pg].records.length / HIST_PAGE_SIZE));
  const prevLastPage = Math.max(1, Math.ceil(recs.length / HIST_PAGE_SIZE));
  renderHistory(pg, Math.min(prevLastPage+1, newTotalPages));
}

function renderHistory(pg, page){
  const cfg=WAREHOUSE_CONFIG[pg];
  const tb=document.getElementById(pg+'-hbody');
  const hc=document.getElementById(pg+'-hcount');
  const pager=document.getElementById(pg+'-hpager');
  if(!tb)return;
  const allRecs=txState[pg].records;

  // ── กรองตาม search text ──
  const q=(histSearchState[pg]||'').toLowerCase();
  const recs = q
    ? allRecs.filter(r =>
        r.item.toLowerCase().includes(q) ||
        r.code.toLowerCase().includes(q)
      )
    : allRecs;

  if(hc)hc.textContent=recs.length+(q?` (กรองจาก ${allRecs.length})`:'');
  const canEdit = canEditHistory();
  const totalCols = (cfg.hasLot ? (cfg.lotSupplier ? 9 : 8) : 7) + (canEdit?1:0);

  if(!recs.length){
    tb.innerHTML=`<tr><td colspan="${totalCols}"><div class="empty"><i class="ti ti-notes"></i><div class="empty-text">ยังไม่มีรายการ</div></div></td></tr>`;
    if(pager) pager.innerHTML='';
    return;
  }

  const totalPages = Math.max(1, Math.ceil(recs.length / HIST_PAGE_SIZE));
  let curP = page!==undefined ? page : (histPageState[pg]||1);
  if(curP < 1) curP = 1;
  if(curP > totalPages) curP = totalPages;
  histPageState[pg] = curP;

  const start = (curP-1)*HIST_PAGE_SIZE;
  const pageRecs = recs.slice(start, start+HIST_PAGE_SIZE);

  tb.innerHTML=pageRecs.map(r=>`<tr ${r.type==='return_bad'?'style="opacity:.75"':''}>
    <td title="${r.timeDetail||''}">${r.time}</td>
    <td><span class="tbadge ${ACTION_BADGE[r.type]}">${r.typeLabel}</span></td>
    <td>${r.name}${r.via==='scan'||r.via==='camera'?'<span style="font-size:9px;color:var(--acc);margin-left:3px">scan</span>':r.via==='batch'?'<span style="font-size:9px;color:var(--grn);margin-left:3px">batch</span>':''}</td>
    <td><span class="dept-pill ${DEPT_PILL_CLS[r.dept]||''}">${r.dept}</span></td>
    <td title="${r.item}">${r.item}</td>
    <td style="font-family:monospace;font-size:10px;color:var(--acc)">${r.code}</td>
    <td>${r.qty}</td>
    ${cfg.hasLot?`<td>${r.lotSW||'-'}</td>`:''}

    ${cfg.lotSupplier?`<td style="font-size:10px;color:var(--ink3)">${r.lotSP||'-'}</td>`:''}
    ${canEdit?`<td style="white-space:nowrap"><button class="icon-btn" title="แก้ไข" onclick="openEditTxById(${r.id},'${pg}')"><i class="ti ti-pencil"></i></button><button class="icon-btn danger" title="ลบ" onclick="deleteTx(${r.id},'${pg}')"><i class="ti ti-trash"></i></button></td>`:''}
  </tr>`).join('');

  // ── Pagination controls ──
  if(pager){
    const showLoadMore = histHasMore[pg] && curP===totalPages;
    const loadMoreBtn = showLoadMore
      ? `<button class="btn btn-sm" style="margin-left:8px" onclick="loadMoreHistory('${pg}')"><i class="ti ti-history"></i> โหลดประวัติเก่าเพิ่ม</button>`
      : '';
    if(totalPages<=1){
      pager.innerHTML=`<span>ทั้งหมด ${recs.length} รายการ</span>${loadMoreBtn}`;
    } else {
      const rangeStart = start+1;
      const rangeEnd = Math.min(start+HIST_PAGE_SIZE, recs.length);
      // สร้างเลขหน้า: แสดงสูงสุด 5 ปุ่ม รอบหน้าปัจจุบัน
      let pages=[];
      let lo=Math.max(1,curP-2), hi=Math.min(totalPages,curP+2);
      if(curP<=2) hi=Math.min(totalPages,5);
      if(curP>=totalPages-1) lo=Math.max(1,totalPages-4);
      for(let i=lo;i<=hi;i++) pages.push(i);
      const btns = pages.map(i=>`<button class="hist-pg ${i===curP?'active':''}" onclick="renderHistory('${pg}',${i})">${i}</button>`).join('');
      pager.innerHTML = `
        <span>${rangeStart}-${rangeEnd} จาก ${recs.length} รายการ</span>
        <div class="hist-pager-btns">
          <button class="hist-pg" onclick="renderHistory('${pg}',${curP-1})" ${curP<=1?'disabled':''}><i class="ti ti-chevron-left" style="font-size:12px"></i></button>
          ${lo>1?`<button class="hist-pg" onclick="renderHistory('${pg}',1)">1</button>${lo>2?'<span style="padding:0 2px">…</span>':''}`:''}
          ${btns}
          ${hi<totalPages?`${hi<totalPages-1?'<span style="padding:0 2px">…</span>':''}<button class="hist-pg" onclick="renderHistory('${pg}',${totalPages})">${totalPages}</button>`:''}
          <button class="hist-pg" onclick="renderHistory('${pg}',${curP+1})" ${curP>=totalPages?'disabled':''}><i class="ti ti-chevron-right" style="font-size:12px"></i></button>
        </div>${loadMoreBtn}`;
    }
  }
}

/* ═══════════════════════════════════════════
   CAMERA
═══════════════════════════════════════════ */
function openCamera(pg){
  currentQRPage=pg; lastCamCode='';
  document.getElementById('camResult').textContent='พุ่งกล้องไปที่ QR หรือ Barcode';
  document.getElementById('camResult').className='cam-result';
  document.getElementById('camLotPickerCam').style.display='none';
  document.getElementById('camOverlay').classList.add('show');
  // autofill แผนกจาก profile
  const deptSel=document.getElementById('camDept');
  if(deptSel&&window._operatorDept){
    const opt=[...deptSel.options].find(o=>o.value===window._operatorDept);
    if(opt) deptSel.value=window._operatorDept;
  }
  camScanner=new Html5Qrcode('cam-reader');
  camScanner.start({facingMode:'environment'},{fps:10,qrbox:{width:250,height:250}},
    rawCode=>{
      lastCamCode=rawCode;
      const parsed=parseScanCode(rawCode);
      const m=masterDB.find(x=>x.code===parsed.itemCode);
      const res=document.getElementById('camResult');
      if(m){
        res.className='cam-result ok';
        res.textContent=`พบ: ${m.name}${parsed.lotSW?' · Lot '+parsed.lotSW:''} · สต็อก ${m.stock}`;
        // autofill lot ถ้าเป็น lot QR
        if(parsed.lotSW){
          document.getElementById('camLotSW').style.display='block';
          document.getElementById('camLotSWVal').textContent=parsed.lotSW;
          document.getElementById('camLotHidden').value=parsed.lotSW;
        } else {
          document.getElementById('camLotSW').style.display='none';
          document.getElementById('camLotHidden').value='';
        }
        // แสดง lot picker ถ้าคลังนี้มี lot และมี lots อยู่
        const hasLotPg = !!WAREHOUSE_CONFIG[m.pg]?.hasLot;
        const lots = hasLotPg ? (lotDB[m.code]||[]).filter(l=>l.stock>0) : [];
        // เรียงเก่าก่อน (FIFO)
        lots.sort((a,b)=>new Date(a.lot_sw)-new Date(b.lot_sw));
        const picker = document.getElementById('camLotPickerCam');
        if(hasLotPg && lots.length){
          picker.style.display='block';
          document.getElementById('camLotPickerList').innerHTML = lots.map(l=>{
            const sw = new Date(l.lot_sw).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'numeric'});
            const sp = l.lot_supplier ? new Date(l.lot_supplier).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'numeric'}) : '';
            const ex = l.expiry_date ? new Date(l.expiry_date).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'numeric'}) : '';
            return `<div class="cam-lot-row" onclick="selectCamLot(this,'${l.lot_sw}')" data-lot="${l.lot_sw}">
              <div style="flex:1">
                <div style="font-size:12px;font-weight:600;color:#fff">${sw}</div>
                <div style="font-size:10px;color:rgba(255,255,255,.5)">
                  ${sp?'Sup: '+sp+' · ':''}คงเหลือ ${l.stock}${ex?' · หมดอายุ: '+ex:''}
                </div>
              </div>
              <i class="ti ti-check" style="display:none;color:#4cd964;font-size:14px"></i>
            </div>`;
          }).join('');
        } else {
          picker.style.display='none';
        }
      }
      else{res.className='cam-result err';res.textContent=`ไม่พบรหัส "${rawCode}"`;}
    },()=>{}
  ).catch(()=>{document.getElementById('camResult').textContent='ไม่สามารถเปิดกล้องได้';});
}

function selectCamLot(el, lotSW) {
  // toggle select
  const already = el.classList.contains('selected');
  document.querySelectorAll('#camLotPickerList .cam-lot-row').forEach(r=>{
    r.classList.remove('selected');
    r.querySelector('.ti-check').style.display='none';
  });
  if(!already){
    el.classList.add('selected');
    el.querySelector('.ti-check').style.display='block';
    document.getElementById('camLotHidden').value = lotSW;
    document.getElementById('camLotSWInput').value = lotSW;
  } else {
    document.getElementById('camLotHidden').value = '';
    document.getElementById('camLotSWInput').value = '';
  }
}
async function confirmCamScan(){
  if(!lastCamCode){alert('ยังไม่ได้สแกน');return;}
  const action=document.getElementById('camAction').value;
  const qty=parseFloat(document.getElementById('camQty').value||1);
  const dept=document.getElementById('camDept')?.value||(window._operatorDept||'คลัง');
  if(!qty||qty<=0){alert('กรุณาระบุจำนวน');return;}
  const parsed=parseScanCode(lastCamCode);
  const m=masterDB.find(x=>x.code===parsed.itemCode);
  if(!m){alert('ไม่พบรหัสในระบบ');return;}
  const pg=m.pg;
  const hasLotPg=!!WAREHOUSE_CONFIG[pg]?.hasLot;

  if(action!=='return_bad'){
    // ดึง lot SW จากทุกแหล่ง — picker > hidden > input > QR
    const pickerSelected = document.querySelector('#camLotPickerList .cam-lot-row.selected');
    const lotSW = pickerSelected?.dataset?.lot
      || document.getElementById('camLotHidden')?.value
      || document.getElementById('camLotSWInput')?.value
      || parsed.lotSW
      || null;
    const lotSP = document.getElementById('camLotSPInput')?.value || null;

    // หา lotId จาก cache หรือโหลดใหม่
    let lotId = null;
    if(hasLotPg && lotSW && (action==='withdraw'||action==='return_good')){
      // โหลด lots ใหม่ให้แน่ใจว่าข้อมูลล่าสุด
      await dbLoadLotsForItem(m.code);
      const cached=(lotDB[m.code]||[]).find(l=>l.lot_sw===lotSW);
      if(cached) lotId=cached.id;
      else {
        showToast(`ไม่พบ Lot ${lotSW} กรุณาตรวจสอบ`, 'err');
        return;
      }
    }

    const res=await dbAdjustStockWithLot(m.code,action,qty,{
      lotId,
      lotSW:(action==='receive')?lotSW:null,
      lotSP:(lotSP&&lotSP.length>0)?lotSP:null,
      name:m.name,
    });
    if(!res.ok) return;
    if(res.new_stock!==undefined) m.stock=res.new_stock;

    // sync lot cache
    if(res.lot_id && lotDB[m.code]){
      const lot=lotDB[m.code].find(l=>l.id===res.lot_id);
      if(lot && res.new_lot_stock!==undefined) lot.stock=res.new_lot_stock;
    }
  }

  await dbUpsertItem(m);

  // ดึง lotSW จริงที่ใช้บันทึก เพื่อใส่ใน rec
  const pickerSelected2 = document.querySelector('#camLotPickerList .cam-lot-row.selected');
  const recLotSW = pickerSelected2?.dataset?.lot
    || document.getElementById('camLotHidden')?.value
    || parsed.lotSW || '-';

  const rec={
    time:dateToday(), timeDetail:timeNow(), type:action, typeLabel:ACTION_LABELS[action],
    name:window._operatorName||'(กล้องสแกน)', dept,
    item:m.name, code:m.code, qty,
    lotSW:recLotSW, pg, via:'camera',
    oldStock:action!=='return_bad'?m.stock+((action==='withdraw'?1:-1)*qty):null,
    newStock:action!=='return_bad'?m.stock:null,
  };
  txState[pg].records.unshift(rec);
  rec.id = await dbInsertTransaction(rec);
  checkAlerts();
  if(currentQRPage===pg) renderHistory(pg,1);
  if(curPage==='master') renderMasterContent();

  document.getElementById('camResult').className='cam-result ok';
  document.getElementById('camResult').textContent=`${ACTION_LABELS[action]} "${m.name}" ${qty} · สต็อก ${m.stock}`;
  lastCamCode='';
  document.getElementById('camQty').value='1';
  document.getElementById('camLotSW').style.display='none';
  document.getElementById('camLotHidden').value='';
  document.getElementById('camLotSWInput').value='';
  document.getElementById('camLotSPInput').value='';
  document.getElementById('camLotPickerCam').style.display='none';
  document.getElementById('camLotPickerList').innerHTML='';
}
function closeCamera(){
  if(camScanner){camScanner.stop().catch(()=>{});camScanner=null;}
  document.getElementById('cam-reader').innerHTML='';
  document.getElementById('camOverlay').classList.remove('show');
  lastCamCode='';
}

/* ═══════════════════════════════════════════
   QR SIDEBAR
═══════════════════════════════════════════ */
function openQR(pg){
  currentQRPage=pg;
  document.getElementById('qrPanelTitle').textContent=`QR — ${WAREHOUSE_CONFIG[pg].label}`;
  document.getElementById('qr-scan-input').value='';
  document.getElementById('qr-scan-qty').value='1';
  document.getElementById('qr-scan-result').className='qr-result';
  document.getElementById('qrSidebar').classList.add('show');
  buildQRList(pg);
  setTimeout(()=>document.getElementById('qr-scan-input').focus(),200);
}
function closeQR(){document.getElementById('qrSidebar').classList.remove('show');currentQRPage=null;}
function buildQRList(pg){
  const list=document.getElementById('qrList');list.innerHTML='';
  masterDB.filter(m=>m.pg===pg).slice(0,50).forEach(m=>{
    const row=document.createElement('div');row.className='qr-list-item';
    const canvas=document.createElement('canvas');canvas.style.cssText='width:56px;height:56px;flex-shrink:0';
    const info=document.createElement('div');info.className='qr-list-info';
    info.innerHTML=`<div class="qr-list-name">${m.name}</div><div class="qr-list-code">${m.code}</div><div class="qr-list-stock">สต็อก: ${m.stock}</div>`;
    row.appendChild(canvas);row.appendChild(info);list.appendChild(row);
    try{new QRCode(canvas,{text:m.code,width:56,height:56,colorDark:'#1c1c1e',colorLight:'#fff',correctLevel:QRCode.CorrectLevel.M});}catch(e){}
  });
}
async function doQRScan(){
  const code=(document.getElementById('qr-scan-input').value||'').trim();
  const action=document.getElementById('qr-scan-action').value;
  const qty=parseFloat(document.getElementById('qr-scan-qty').value||1);
  const res=document.getElementById('qr-scan-result');
  if(!code){res.className='qr-result err';res.textContent='กรุณาสแกนหรือพิมพ์รหัส';setTimeout(()=>res.className='qr-result',2500);return;}
  const m=masterDB.find(x=>x.code.toLowerCase()===code.toLowerCase());
  if(!m){res.className='qr-result err';res.textContent=`ไม่พบรหัส "${code}"`;setTimeout(()=>res.className='qr-result',3000);return;}
  if(action==='withdraw'&&qty>m.stock){res.className='qr-result err';res.textContent=`สต็อกไม่พอ (มี ${m.stock} เหลือ)`;setTimeout(()=>res.className='qr-result',3000);return;}
  if(action==='receive'||action==='return_good') m.stock+=qty;
  else if(action==='withdraw') m.stock=Math.max(0,m.stock-qty);
  const rpcRes=await dbAdjustStockWithLot(m.code,action,qty,{name:m.name});
  if(!rpcRes.ok){res.className='qr-result err';res.textContent=rpcRes.error||'เกิดข้อผิดพลาด';setTimeout(()=>res.className='qr-result',3000);return;}
  if(rpcRes.new_stock!==undefined) m.stock=rpcRes.new_stock;
  await dbUpsertItem(m);
  const pg=m.pg;
  const rec={time:timeNow(),type:action,typeLabel:ACTION_LABELS[action],name:'(QR)',dept:(WAREHOUSE_CONFIG[pg]?.depts||[''])[0],item:m.name,code:m.code,qty,lotSW:'-',pg,via:'scan'};
  txState[pg].records.unshift(rec);
  rec.id = await dbInsertTransaction(rec);
  checkAlerts();if(currentQRPage===pg)renderHistory(pg,1);
  res.className='qr-result ok';
  res.textContent=`${ACTION_LABELS[action]} "${m.name}" ${qty} · สต็อก ${m.stock}`;
  document.getElementById('qr-scan-input').value='';document.getElementById('qr-scan-qty').value='1';
  buildQRList(pg);setTimeout(()=>res.className='qr-result',4000);
}

/* ═══════════════════════════════════════════
   MASTER PAGE
═══════════════════════════════════════════ */
function renderMasterPage(){
  const div=document.getElementById('page-master'); if(!div)return;
  const alerts=getAlertItems(null);
  let alertHtml='';
  if(alerts.length){
    alertHtml=`<div class="alert-bar"><i class="ti ti-alert-triangle"></i><div>
      <div class="alert-bar-title">พบ ${alerts.length} รายการสต็อกต่ำ</div>
      <div class="alert-items">${alerts.slice(0,6).map(i=>`<span class="alert-chip">${i.name} (${i.stock})</span>`).join('')}${alerts.length>6?`<span class="alert-chip">+${alerts.length-6}</span>`:''}</div>
    </div></div>`;
  }

  div.innerHTML=`
    <div class="page-header">
      <div><div class="page-title">Master Data</div>
        <div class="page-sub">จัดการรายการ หมวดหมู่ และ QR Code</div></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn btn-sm" onclick="exportAllCsv()" title="Export ทุกอย่าง: สต็อก + ประวัติ + Lot">
          <i class="ti ti-table-export"></i> Export ทั้งหมด</button>
        ${canManageMaster() ? `<button class="btn btn-primary btn-sm" onclick="showAddForm()">
          <i class="ti ti-plus"></i> เพิ่มรายการ</button>` : ''}
      </div>
    </div>
    <div class="card" style="margin-bottom:11px">
      <div class="card-title" style="cursor:pointer;user-select:none;margin-bottom:0" onclick="toggleAccordion('binBody','binChev')">
        <div class="card-title-left"><i class="ti ti-map-pin" style="color:var(--ink3)"></i>
          <span style="color:var(--ink2)">พิกัดชั้นวาง (Bin Location)</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <button class="btn btn-sm btn-primary" onclick="event.stopPropagation();showBinForm()">
            <i class="ti ti-plus"></i> เพิ่มพิกัด</button>
          <i class="ti ti-chevron-down" id="binChev" style="color:var(--ink4);font-size:13px;transition:transform .2s;transform:rotate(-90deg)"></i>
        </div>
      </div>
      <div id="binBody" style="display:none;margin-top:12px">
        <div id="binAddForm" style="display:none;margin-bottom:10px;padding:11px;background:var(--s2);border:1px solid var(--line);border-radius:var(--r)">
          <div class="form-grid" style="margin-bottom:8px">
            <div class="fg"><label class="fl">โซน <span class="req">*</span></label>
              <input class="fi" id="bin-zone" placeholder="เช่น ZN1, COLD"></div>
            <div class="fg"><label class="fl">แถว <span class="req">*</span></label>
              <input class="fi" id="bin-row" placeholder="เช่น A, B, C"></div>
            <div class="fg"><label class="fl">ชั้น <span class="req">*</span></label>
              <input class="fi" id="bin-level" placeholder="เช่น 01, 02"></div>
            <div class="fg"><label class="fl">ชื่อเพิ่มเติม</label>
              <input class="fi" id="bin-label" placeholder="เช่น ตู้แช่เย็น"></div>
          </div>
          <div style="display:flex;gap:7px;justify-content:flex-end">
            <button class="btn btn-sm" onclick="showBinForm()">ยกเลิก</button>
            <button class="btn btn-primary btn-sm" onclick="addBinLocation()">
              <i class="ti ti-check"></i> บันทึกพิกัด</button>
          </div>
        </div>
        <div id="binList" style="display:flex;flex-wrap:wrap;gap:5px">
          ${binLocations.length ? binLocations.map(b=>
            `<div style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;background:var(--acc-bg);border:1px solid var(--line);border-radius:6px;margin-bottom:3px">
              <span style="font-size:11px;color:var(--acc);font-family:monospace;font-weight:500">${b.code}</span>
              ${b.label?`<span style="font-size:10px;color:var(--ink3)">${b.label}</span>`:''}
              <button onclick="editBinLocation(${b.id},'${b.zone}','${b.row}','${b.level}','${(b.label||'').replace(/'/g,"\\'")}')" style="background:none;border:none;cursor:pointer;color:var(--ink4);padding:0;font-size:12px;line-height:1" title="แก้ไข"><i class="ti ti-pencil"></i></button>
              <button onclick="deleteBinLocation(${b.id})" style="background:none;border:none;cursor:pointer;color:var(--ink4);padding:0;font-size:12px;line-height:1" title="ลบ"><i class="ti ti-x"></i></button>
            </div>`
          ).join('') : '<span style="font-size:12px;color:var(--ink3)">ยังไม่มีพิกัด — กด "+ เพิ่มพิกัด" เพื่อเริ่มต้น</span>'}
        </div>
      </div>
    </div>
    <div class="card" id="addFormCard" style="display:none;margin-bottom:11px">
      <div class="card-title">
        <div class="card-title-left"><i class="ti ti-plus"></i> เพิ่มรายการใหม่</div>
        <button class="btn btn-sm" onclick="hideAddForm()">ยกเลิก</button>
      </div>
      <div id="addFormBody"></div>
    </div>
    <div class="card">
      <div class="master-search-bar">
        <input id="masterSearch" placeholder="ค้นหารายการหรือรหัส..." oninput="renderMasterContent()">
      </div>
      <div id="masterContent"></div>
    </div>`;

  buildCatTabs();
  renderMasterContent();
  buildAddForm();
}

function buildCatTabs(){
  const container=document.getElementById('masterCatTabs'); if(!container)return;
  const tabs=[
    {key:'all',label:'ทั้งหมด'},
    ...WAREHOUSE_PAGES.map(pg=>({key:pg,label:WAREHOUSE_CONFIG[pg].label})),
    {key:'alert',label:'<i class="ti ti-alert-triangle" style="font-size:10px"></i> แจ้งเตือน'},
  ];
  container.innerHTML=tabs.map(t=>
    `<div class="cat-tab ${t.key===masterCatFilter?'active':''}" onclick="setCatFilter('${t.key}',this)">${t.label}</div>`
  ).join('');
}
function setCatFilter(c,el){
  masterCatFilter=c;
  document.querySelectorAll('.cat-tab').forEach(t=>t.classList.remove('active'));
  el.classList.add('active');
  renderMasterContent();
}

function buildAddForm(){
  const body=document.getElementById('addFormBody'); if(!body)return;
  const pgOpts=WAREHOUSE_PAGES.map(pg=>{
    const cfg=WAREHOUSE_CONFIG[pg];
    const subcats=[...new Set(masterDB.filter(m=>m.pg===pg).map(m=>m.subcat).filter(Boolean))];
    const opts=subcats.map(s=>`<option value="${pg}|${s}">${cfg.label} — ${s}</option>`).join('');
    return `<optgroup label="${cfg.label}">${opts}<option value="${pg}|">— หมวดใหม่ใน ${cfg.label}</option></optgroup>`;
  }).join('');

  body.innerHTML=`
    <div class="add-form-grid" style="margin-bottom:9px">
      <div class="fg"><label class="fl">ชื่อรายการ <span class="req">*</span></label>
        <input class="fi" id="new-name" placeholder="ชื่อรายการ"></div>
      <div class="fg"><label class="fl">คลัง / หมวดหมู่ <span class="req">*</span></label>
        <select class="fi" id="new-cat" style="padding:7px 9px" onchange="onNewCatChange()">
          <option value="">-- เลือกคลัง --</option>${pgOpts}
        </select></div>
    </div>
    <div id="new-subcat-row" style="display:none;margin-bottom:9px">
      <div class="fg"><label class="fl">ชื่อหมวดหมู่ใหม่ <span class="req">*</span></label>
        <input class="fi" id="new-subcat-name" placeholder="เช่น Herbal, Special Blend"></div>
    </div>
    <div class="form-grid" style="margin-bottom:9px">
      <div class="fg"><label class="fl">สต็อกเริ่มต้น</label>
        <input class="fi" id="new-stock" type="number" min="0" step="0.01" value="0" inputmode="decimal"></div>
      <div class="fg"><label class="fl">Min</label>
        <input class="fi" id="new-min" type="number" min="0" step="0.01" placeholder="0" inputmode="decimal"></div>
      <div class="fg"><label class="fl">Max</label>
        <input class="fi" id="new-max" type="number" min="0" step="0.01" placeholder="0" inputmode="decimal"></div>
    </div>
    <div id="new-spec-row" style="display:none;margin-bottom:9px">
      <div class="fg"><label class="fl">สเปกอุปกรณ์</label>
        <textarea class="fta" id="new-spec" rows="4" placeholder="รายละเอียดและคุณสมบัติของอุปกรณ์..."></textarea></div>
    </div>
    <div class="fg" style="margin-bottom:9px">
      <label class="fl"><i class="ti ti-map-pin" style="font-size:11px"></i> พิกัดชั้นวาง</label>
      <select class="fi" id="new-bin" style="padding:7px 9px">
        ${buildBinSelectHtml()}
      </select>
    </div>
    <div style="display:flex;justify-content:flex-end">
      <button class="btn btn-primary" id="add-item-btn" onclick="addMasterItem()">
        <i class="ti ti-check"></i> บันทึก</button>
    </div>`;
}
function onNewCatChange(){
  const val=document.getElementById('new-cat')?.value||'';
  const[pg]=val.split('|');
  const[,subcat]=val.split('|');
  const row=document.getElementById('new-subcat-row');
  if(row)row.style.display=subcat===''?'block':'none';
  const specRow=document.getElementById('new-spec-row');
  if(specRow)specRow.style.display=(pg&&WAREHOUSE_CONFIG[pg]?.hasSpec)?'block':'none';
}
function showAddForm(){ const c=document.getElementById('addFormCard');if(c){c.style.display='block';c.scrollIntoView({behavior:'smooth',block:'nearest'});} }
function hideAddForm(){ const c=document.getElementById('addFormCard');if(c)c.style.display='none'; }

async function addMasterItem(){
  const name=(document.getElementById('new-name')?.value||'').trim();
  const catVal=document.getElementById('new-cat')?.value||'';
  const stock=parseFloat(document.getElementById('new-stock')?.value||0)||0;
  const min=parseFloat(document.getElementById('new-min')?.value||0)||0;
  const max=parseFloat(document.getElementById('new-max')?.value||0)||0;
  if(!name){showToast('กรุณาระบุชื่อรายการ','err');return;}
  if(!catVal){showToast('กรุณาเลือกหมวดหมู่','err');return;}
  const[pg,subcatRaw]=catVal.split('|');
  let subcat=subcatRaw;
  if(!subcat){
    subcat=(document.getElementById('new-subcat-name')?.value||'').trim();
    if(!subcat){showToast('กรุณาระบุชื่อหมวดหมู่ใหม่','err');return;}
  }
  setLoading('add-item-btn',true,'กำลังบันทึก...');
  const seq=nextSeq(pg,subcat);
  const code=buildCode(pg,subcat,seq);

  // ตรวจสอบรหัสซ้ำก่อนบันทึก ป้องกันชนกับรายการที่มีอยู่
  if(masterDB.find(x=>x.code===code)){
    setLoading('add-item-btn',false);
    showToast(`รหัส ${code} มีอยู่แล้วในระบบ กรุณาลองใหม่`,'err');
    return;
  }

  const newItem={code,name,pg,subcat,stock,min,max,seq};
  // บันทึก spec ถ้าเป็นคลังอุปกรณ์
  if(WAREHOUSE_CONFIG[pg]?.hasSpec){
    const spec=(document.getElementById('new-spec')?.value||'').trim();
    if(spec) specDB[code]=spec;
  }
  // บันทึกพิกัดชั้นวางถ้าเลือกไว้
  const bin=(document.getElementById('new-bin')?.value||'').trim();
  if(bin) locationDB[code]=bin;
  const ok=await dbUpsertItem(newItem);
  setLoading('add-item-btn',false);
  if(ok){
    masterDB.push(newItem);
    checkAlerts(); hideAddForm(); buildAddForm(); renderMasterContent();
    showToast(`เพิ่ม "${name}" (${code}) สำเร็จ`);
  } else {
    showToast(`บันทึกไม่สำเร็จ — ${code} อาจไม่ถูกบันทึกลงระบบ`,'err');
  }
}

/* ── EDIT ── */
function editStock(code){ const m=masterDB.find(x=>x.code===code);if(!m)return;document.getElementById('editStockId').value=code;document.getElementById('editStockName').textContent=m.name;document.getElementById('editStockVal').value=m.stock;document.getElementById('editStockModal').classList.add('show'); }
async function saveEditStock(){ const code=document.getElementById('editStockId').value;const val=parseFloat(document.getElementById('editStockVal').value);if(isNaN(val)||val<0){showToast('ค่าไม่ถูกต้อง','err');return;}const m=masterDB.find(x=>x.code===code);if(m){m.stock=val;await dbUpsertItem(m);}checkAlerts();closeModal('editStockModal');renderMasterContent(); }
async function editMinMax(code){
  const m=masterDB.find(x=>x.code===code);if(!m)return;
  document.getElementById('editMMId').value=code;
  document.getElementById('editMMName').textContent=m.name;
  document.getElementById('editMMMin').value=m.min;
  document.getElementById('editMMMax').value=m.max;
  const sf=document.getElementById('editMMSupplierFields');
  if(sf){
    sf.style.display=SUPPLIER_FIELDS?'grid':'none';
    // โหลด purchase_suppliers เข้า dropdown
    const supSel = document.getElementById('editMMSupplier');
    if (supSel) {
      if (paymentSuppliersDB.length === 0) await loadThPaymentSuppliers();
      supSel.innerHTML = '<option value="">— เลือกผู้จำหน่าย —</option>' +
        paymentSuppliersDB.map(s=>`<option value="${s.name}"${m.supplier_name===s.name?' selected':''}>${s.name}</option>`).join('');
    }
    const leadLabel=document.getElementById('editMMLeadTimeLabel');
    const leadInput=document.getElementById('editMMLeadTime');
    if(SUPPLIER_FIELDS==='date'){
      if(leadLabel) leadLabel.textContent='วันที่ส่งของรอบถัดไป';
      if(leadInput){ leadInput.type='date'; leadInput.value=m.next_delivery_date||''; }
    } else if(SUPPLIER_FIELDS==='days'){
      if(leadLabel) leadLabel.textContent='Lead time (วัน)';
      if(leadInput){ leadInput.type='number'; leadInput.min='0'; leadInput.step='1'; leadInput.value=m.lead_time_days||''; }
    }
  }
  document.getElementById('editMinMaxModal').classList.add('show');
}
async function saveEditMinMax(){
  const code=document.getElementById('editMMId').value;
  const mn=parseFloat(document.getElementById('editMMMin').value);
  const mx=parseFloat(document.getElementById('editMMMax').value);
  if(isNaN(mn)||isNaN(mx)){showToast('ค่าไม่ถูกต้อง','err');return;}
  const m=masterDB.find(x=>x.code===code);
  if(m){
    m.min=mn;m.max=mx;
    if(SUPPLIER_FIELDS){
      m.supplier_name=(document.getElementById('editMMSupplier')?.value||'').trim()||null;
      const leadVal=document.getElementById('editMMLeadTime')?.value||'';
      if(SUPPLIER_FIELDS==='date'){
        m.next_delivery_date=leadVal||null;
      } else if(SUPPLIER_FIELDS==='days'){
        const lt=parseInt(leadVal);
        m.lead_time_days=isNaN(lt)?null:lt;
      }
    }
    await dbUpsertItem(m);
  }
  checkAlerts();closeModal('editMinMaxModal');renderMasterContent();
}
function editSpec(code){
  const m=masterDB.find(x=>x.code===code);if(!m)return;
  document.getElementById('editSpecId').value=code;
  document.getElementById('editSpecName').textContent=m.name;
  document.getElementById('editSpecVal').value=specDB[code]||'';
  document.getElementById('editSpecModal').classList.add('show');
}
async function saveEditSpec(){
  const code=document.getElementById('editSpecId').value;
  const spec=(document.getElementById('editSpecVal').value||'').trim();
  specDB[code]=spec||'';
  const m=masterDB.find(x=>x.code===code);
  if(m)await dbUpsertItem(m);
  closeModal('editSpecModal');
  renderMasterContent();
  showToast('บันทึกสเปกเรียบร้อย');
}

function editName(code){ const m=masterDB.find(x=>x.code===code);if(!m)return;document.getElementById('editNameId').value=code;document.getElementById('editNameVal').value=m.name;document.getElementById('editNameModal').classList.add('show'); }
async function saveEditName(){
  const code = document.getElementById('editNameId').value;
  const nm   = (document.getElementById('editNameVal').value||'').trim();
  if(!nm){ showToast('กรุณาระบุชื่อ','err'); return; }
  const m = masterDB.find(x=>x.code===code);
  if(m){
    m.name = nm;
    await dbUpsertItem(m);
    // อัปเดตชื่อใน transactions และ lots ด้วย
    await Promise.all([
      sb.from('transactions').update({ item_name: nm }).eq('item_code', code),
      sb.from('lots').update({ item_name: nm }).eq('item_code', code),
    ]);
    // อัปเดต txState cache ที่โหลดไว้แล้ว
    for (const pg of WAREHOUSE_PAGES) {
      if (txState[pg]?.records) {
        txState[pg].records.forEach(r => { if(r.code===code) r.item=nm; });
      }
    }
  }
  closeModal('editNameModal');
  renderMasterContent();
  showToast(`เปลี่ยนชื่อเป็น "${nm}" สำเร็จ`);
}
function editLoc(code){
  const m=masterDB.find(x=>x.code===code);if(!m)return;
  document.getElementById('editLocId').value=code;
  document.getElementById('editLocName').textContent=m.name;
  // สร้าง dropdown จาก binLocations
  const sel=document.getElementById('editLocVal');
  if(sel){
    sel.innerHTML='<option value="">— ไม่ระบุพิกัด —</option>'+
      binLocations.map(b=>`<option value="${b.code}" ${locationDB[code]===b.code?'selected':''}>${b.code}${b.label?' — '+b.label:''}</option>`).join('');
  }
  document.getElementById('editLocModal').classList.add('show');
}
async function saveEditLoc(){
  const code=document.getElementById('editLocId').value;
  const loc=(document.getElementById('editLocVal').value||'').trim();
  locationDB[code]=loc;
  // update เฉพาะ note column โดยตรง ไม่ต้องผ่าน dbUpsertItem
  const { error } = await sb.from('items').update({ note: loc }).eq('code', code);
  if(error){ console.error('saveEditLoc:', error.message); showToast('บันทึกไม่สำเร็จ','err'); return; }
  closeModal('editLocModal');
  renderMasterContent();
  showToast('บันทึกพิกัดเรียบร้อย');
}
async function deleteMasterItem(code){ if(!canManageMaster()){showToast('ไม่มีสิทธิ์ลบรายการ','err');return;} if(!confirm('ลบรายการนี้? ข้อมูลจะหายถาวร'))return;masterDB=masterDB.filter(m=>m.code!==code);delete locationDB[code];await dbDeleteItem(code);checkAlerts();renderMasterContent(); }

/* ── ย้ายหมวดหมู่ (subcat) ── */
function moveWarehouse(code) {
  const m = masterDB.find(x => x.code === code);
  if (!m) return;
  document.getElementById('moveWhId').value = code;
  document.getElementById('moveWhName').textContent = m.name;
  document.getElementById('moveWhCurrent').textContent = WAREHOUSE_CONFIG[m.pg]?.label || m.pg;
  const sel = document.getElementById('moveWhTarget');
  sel.innerHTML = Object.entries(WAREHOUSE_CONFIG)
    .filter(([pg]) => pg !== m.pg)
    .map(([pg, cfg]) => `<option value="${pg}">${cfg.label}</option>`)
    .join('');
  document.getElementById('moveWhModal').classList.add('show');
}

async function saveMovedWarehouse() {
  const code  = document.getElementById('moveWhId').value;
  const newPg = document.getElementById('moveWhTarget').value;
  const m = masterDB.find(x => x.code === code);
  if (!m || !newPg) return;
  const { error } = await sb.from('items').update({ pg: newPg }).eq('code', code);
  if (error) { showToast('ย้ายไม่สำเร็จ', 'err'); return; }
  m.pg = newPg;
  closeModal('moveWhModal');
  renderMasterContent();
  showToast(`ย้าย "${m.name}" ไป ${WAREHOUSE_CONFIG[newPg]?.label || newPg} แล้ว`);
}

function editSubcat(code){
  const m=masterDB.find(x=>x.code===code); if(!m) return;
  document.getElementById('editSubcatId').value=code;
  document.getElementById('editSubcatName').textContent=m.name;
  document.getElementById('editSubcatCurrent').textContent=m.subcat||'(ไม่มีหมวดหมู่)';

  // รวมรายชื่อ subcat ที่มีอยู่จริงในระบบ + ที่ตั้งไว้ใน WAREHOUSE_CONFIG
  const cfg = WAREHOUSE_CONFIG[m.pg];
  const fromConfig = cfg?.subcats || [];
  const fromData = [...new Set(masterDB.filter(x=>x.pg===m.pg).map(x=>x.subcat).filter(Boolean))];
  const all = [...new Set([...fromConfig, ...fromData])].sort();

  const sel = document.getElementById('editSubcatSelect');
  sel.innerHTML = all.map(s=>`<option value="${s}" ${s===m.subcat?'selected':''}>${s}</option>`).join('')
    + `<option value="__new__">-- หมวดหมู่ใหม่ --</option>`;

  document.getElementById('editSubcatNewRow').style.display='none';
  document.getElementById('editSubcatNewName').value='';
  document.getElementById('editSubcatModal').classList.add('show');
}

function onEditSubcatSelectChange(){
  const v = document.getElementById('editSubcatSelect').value;
  document.getElementById('editSubcatNewRow').style.display = (v==='__new__') ? 'block' : 'none';
}

async function saveEditSubcat(){
  const code = document.getElementById('editSubcatId').value;
  const m = masterDB.find(x=>x.code===code); if(!m) return;
  let target = document.getElementById('editSubcatSelect').value;
  if (target === '__new__') {
    target = (document.getElementById('editSubcatNewName').value||'').trim();
    if (!target) { showToast('กรุณาระบุชื่อหมวดหมู่ใหม่','err'); return; }
  }
  if (target === m.subcat) { closeModal('editSubcatModal'); return; }
  m.subcat = target;
  await dbUpsertItem(m);
  closeModal('editSubcatModal');
  renderMasterContent();
  showToast(`ย้ายไปหมวดหมู่ "${target}" สำเร็จ`);
}

/* ── MASTER CONTENT ── */
function showBinForm(){
  const f=document.getElementById('binAddForm');
  if (!f) return;
  const isVisible = f.style.display !== 'none';
  f.style.display = isVisible ? 'none' : 'block';
  if (!isVisible) {
    ['bin-zone','bin-row','bin-level','bin-label'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
    delete f.dataset.editId;
    const btn=f.querySelector('button.btn-primary');
    if(btn){btn.innerHTML='<i class="ti ti-check"></i> บันทึกพิกัด';btn.onclick=addBinLocation;}
  }
}
function editBinLocation(id, zone, row, level, label) {
  // เติมข้อมูลเดิมลงในฟอร์ม แล้วเปลี่ยนปุ่มเป็น "บันทึกการแก้ไข"
  document.getElementById('bin-zone').value  = zone;
  document.getElementById('bin-row').value   = row;
  document.getElementById('bin-level').value = level;
  document.getElementById('bin-label').value = label;
  document.getElementById('binAddForm').style.display = 'block';
  document.getElementById('binAddForm').dataset.editId = id;
  // เปลี่ยนปุ่มบันทึก
  const btn = document.querySelector('#binAddForm button.btn-primary');
  if (btn) { btn.innerHTML = '<i class="ti ti-check"></i> บันทึกการแก้ไข'; btn.onclick = saveBinLocation; }
}

async function saveBinLocation() {
  const id    = parseInt(document.getElementById('binAddForm').dataset.editId);
  const zone  = (document.getElementById('bin-zone')?.value||'').trim().toUpperCase();
  const row   = (document.getElementById('bin-row')?.value||'').trim().toUpperCase();
  const level = (document.getElementById('bin-level')?.value||'').trim();
  const label = (document.getElementById('bin-label')?.value||'').trim();
  if (!zone||!row||!level){ showToast('กรุณากรอก โซน แถว และชั้นให้ครบ','err'); return; }

  const { data, error } = await sb.from('bin_locations')
    .update({ zone, row, level, label })
    .eq('id', id)
    .select().single();
  if (error) { showToast('แก้ไขไม่สำเร็จ','err'); return; }

  // อัปเดต locationDB ของสินค้าที่ใช้พิกัดเดิม
  const oldBin = binLocations.find(b => b.id === id);
  if (oldBin) {
    const oldCode = oldBin.code;
    const newCode = data.code;
    if (oldCode !== newCode) {
      // อัปเดตสินค้าที่ใช้พิกัดเดิมให้ชี้ไปพิกัดใหม่
      Object.keys(locationDB).forEach(k => {
        if (locationDB[k] === oldCode) locationDB[k] = newCode;
      });
      await sb.from('items').update({ note: newCode }).eq('note', oldCode);
    }
  }

  // รีเซ็ตฟอร์ม
  binLocations = binLocations.map(b => b.id === id ? {...b, ...data} : b);
  showBinForm();
  renderMasterPage();
  showToast('แก้ไขพิกัดเรียบร้อย');
}

async function addBinLocation(){
  const zone=(document.getElementById('bin-zone')?.value||'').trim().toUpperCase();
  const row=(document.getElementById('bin-row')?.value||'').trim().toUpperCase();
  const level=(document.getElementById('bin-level')?.value||'').trim();
  const label=(document.getElementById('bin-label')?.value||'').trim();
  if(!zone||!row||!level){showToast('กรุณากรอก โซน แถว และ ชั้น','err');return;}
  const data=await dbSaveBinLocation(zone,row,level,label);
  if(data){
    showToast(`เพิ่มพิกัด ${data.code} สำเร็จ`);
    renderMasterPage();
  }
}
async function deleteBinLocation(id){
  if(!confirm('ลบพิกัดนี้?'))return;
  const{error}=await sb.from('bin_locations').delete().eq('id',id);
  if(!error){
    binLocations=binLocations.filter(b=>b.id!==id);
    renderMasterPage();
  }
}

function renderMasterContent(){
  const search  = (document.getElementById('masterSearch')?.value||'').toLowerCase();
  const content = document.getElementById('masterContent'); if(!content)return;

  // init pg filter
  if(!masterPgFilter) masterPgFilter = WAREHOUSE_PAGES[0] || 'finish';

  const cfg = WAREHOUSE_CONFIG[masterPgFilter] || {};

  // หมวดหมู่ย่อยของคลังที่เลือก
  const pgItems = masterPgFilter === '_alert'
    ? masterDB.filter(m => m.min > 0 && m.stock <= m.min)
    : masterDB.filter(m => m.pg === masterPgFilter);
  const subcats = masterPgFilter === '_alert'
    ? []
    : [...new Set(pgItems.map(m => m.subcat||'ไม่มีหมวดหมู่'))].filter(Boolean).sort();
  if(!masterSubFilter || !subcats.includes(masterSubFilter)) masterSubFilter = subcats[0] || '';

  // รายการในหมวดย่อยนั้น
  const filtered = masterPgFilter === '_alert'
    ? pgItems.filter(m => !search || m.name.toLowerCase().includes(search) || m.code.toLowerCase().includes(search))
    : pgItems.filter(m => {
        const sub = m.subcat||'ไม่มีหมวดหมู่';
        if(sub !== masterSubFilter) return false;
        if(search && !m.name.toLowerCase().includes(search) && !m.code.toLowerCase().includes(search)) return false;
        return true;
      });

  // Warehouse tabs — แสดงเฉพาะ 3 คลัง + แจ้งเตือน ในแถวเดียว
  const alertCount = masterDB.filter(m => m.min > 0 && m.stock <= m.min).length;
  const whTabDefs = [
    { pg: 'finish',   icon: 'ti-package' },
    { pg: 'equip_th', icon: 'ti-tool' },
    { pg: 'teahouse', icon: 'ti-building-store' },
  ];
  const whTabs = whTabDefs.map(({pg, icon}) => {
    const label = WAREHOUSE_CONFIG[pg]?.label || pg;
    const cnt = masterDB.filter(m=>m.pg===pg).length;
    const isActive = masterPgFilter === pg;
    return `<button onclick="masterPgFilter='${pg}';masterSubFilter='';renderMasterContent()"
      style="padding:6px 14px;border-radius:8px;font-size:12px;cursor:pointer;white-space:nowrap;font-family:inherit;
      display:inline-flex;align-items:center;gap:5px;
      ${isActive
        ? 'background:var(--ink);color:var(--surface);border:0.5px solid var(--ink);font-weight:500;box-shadow:0 2px 6px rgba(0,0,0,.12)'
        : 'background:transparent;color:var(--ink4);border:0.5px solid var(--line)'}">
      <i class="ti ${icon}" style="font-size:12px"></i>
      ${label}
      <span style="font-size:10px;${isActive?'opacity:.7':'opacity:.45'}">${cnt}</span>
    </button>`;
  }).join('') +
  `<button onclick="masterPgFilter='_alert';masterSubFilter='';renderMasterContent()"
    style="padding:6px 14px;border-radius:8px;font-size:12px;cursor:pointer;white-space:nowrap;font-family:inherit;
    display:inline-flex;align-items:center;gap:5px;margin-left:auto;
    ${masterPgFilter==='_alert'
      ? 'background:#b03030;color:#fff;border:0.5px solid #b03030;font-weight:500'
      : `background:${alertCount?'#fde8e8':'transparent'};color:${alertCount?'#b03030':'var(--ink4)'};border:0.5px solid ${alertCount?'#e8a0a0':'var(--line)'}`}">
    <i class="ti ti-bell" style="font-size:12px"></i>
    แจ้งเตือน
    ${alertCount?`<span style="font-size:10px;font-weight:500">${alertCount}</span>`:''}
  </button>`;

  // Category cards
  const catCards = subcats.map(sub => {
    const subItems = pgItems.filter(m=>(m.subcat||'ไม่มีหมวดหมู่')===sub);
    const lowCnt = subItems.filter(m=>m.min>0&&m.stock<=m.min).length;
    const isActive = sub === masterSubFilter;
    return `<div onclick="masterSubFilter='${sub}';renderMasterContent()"
      style="background:var(--surface);border:0.5px solid ${isActive?'var(--ink)':'var(--line)'};border-radius:10px;padding:10px 12px;cursor:pointer;
      background:${isActive?'var(--s2)':'var(--surface)'}">
      <div style="font-size:11px;font-weight:500">${sub}</div>
      <div style="font-size:10px;color:var(--ink4);margin-top:2px">${subItems.length} รายการ</div>
      ${lowCnt?`<div style="font-size:10px;color:var(--red);margin-top:1px">${lowCnt} ต่ำกว่า Min</div>`:''}
    </div>`;
  }).join('');

  // Item rows
  const rows = filtered.map(m => itemRowHtml(m)).join('') ||
    `<div style="padding:32px;text-align:center;color:var(--ink4)"><i class="ti ti-search" style="font-size:24px;display:block;margin-bottom:8px;opacity:.3"></i>ไม่พบรายการ</div>`;

  content.innerHTML = `
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px" id="wh-tabs">${whTabs}</div>

    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;margin-bottom:12px">${catCards}</div>

    <div style="border:0.5px solid var(--line);border-radius:10px;overflow:hidden">
      <div style="padding:9px 14px;background:var(--s2);border-bottom:0.5px solid var(--line);display:flex;align-items:center;justify-content:space-between">
        <span style="font-size:12px;font-weight:500">${masterSubFilter} · ${filtered.length} รายการ</span>
        ${canManageMaster()?`<button class="btn btn-sm" onclick="showAddForm()" style="font-size:11px">+ เพิ่มรายการ</button>`:''}
      </div>
      <div class="item-list">${rows}</div>
    </div>`;
}

function itemRowHtml(m){
    const st=stockStatus(m);
    const pct=m.max>0?Math.min(100,Math.round(m.stock/m.max*100)):0;
    const fC=st==='out'?'fill-out':st==='low'?'fill-low':'fill-ok';
    const sC=st==='out'?'si-out':st==='low'?'si-low':'si-ok';
    const sL=st==='out'?'หมด':st==='low'?'ต่ำ':'ปกติ';
    const sI=st==='out'?'ti-circle-x':st==='low'?'ti-alert-triangle':'ti-check';
    const cls=st==='out'?'out-stock':st==='low'?'low-stock':'';
    const loc=locationDB[m.code]||'';
    const hasLotPg=(WAREHOUSE_CONFIG[m.pg]?.hasLot);
    const allLots=hasLotPg?(lotDB[m.code]||[]):[];
    const activeLots=allLots.filter(l=>l.stock>0);
    const zeroLots=allLots.filter(l=>l.stock<=0);
    const lotSubHtml=allLots.length
      ?[...activeLots,...zeroLots].map(l=>{
          const sw=l.lot_sw?new Date(l.lot_sw).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'numeric'}):' ?';
          const sp=l.lot_supplier?new Date(l.lot_supplier).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'numeric'}):'';
          const ex=l.expiry_date?new Date(l.expiry_date).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'numeric'}):'';
          const isEmpty=l.stock<=0;
          const isExpired=l.expiry_date&&new Date(l.expiry_date)<new Date();
          const noteHtml=l.note?`<span style="font-size:10px;color:var(--ink3);margin-left:8px">${l.note}</span>`:'';
          return`<div class="lot-sub-row" style="${isEmpty?'opacity:.45':''}${isExpired?';background:#fdf2f2':''}">
            <span class="lot-date">${sw}${isEmpty?' <span style="font-size:9px;color:var(--red)">หมด</span>':''}</span>
            <span class="lot-stock-val">คงเหลือ ${l.stock}</span>
            ${noteHtml}
            ${sp?`<span style="font-size:10px;color:var(--ink3);margin-left:8px">Sup: ${sp}</span>`:''}
            ${ex?`<span style="font-size:10px;color:${isExpired?'var(--red)':'var(--ink4)'};margin-left:8px">${isExpired?'⚠️ หมดอายุ':'หมดอายุ'}: ${ex}</span>`:''}
          </div>`;
        }).join('')
      :'<div class="lot-empty">ยังไม่มี Lot</div>';
    return`<div class="item-row ${cls}">
      <div class="ir-main">
        <div class="ir-name" title="${m.name}">${m.name}</div>
        <div class="ir-code">${m.code}</div>
        ${(WAREHOUSE_CONFIG[m.pg]?.hasSpec && specDB[m.code])?`<div style="font-size:11px;color:var(--ink3);margin-top:2px;margin-bottom:4px;line-height:1.5;white-space:pre-wrap">${specDB[m.code]}</div>`:''}
        <div class="ir-meta">
          <span class="ir-stock"><strong>${m.stock}</strong></span>
          ${(m.min>0||m.max>0)?`
            <div class="stock-bar" style="width:80px"><div class="stock-bar-fill ${fC}" style="width:${pct}%"></div></div>
            <span class="ir-si ${sC}"><i class="ti ${sI}" style="font-size:10px"></i> ${sL}</span>
            <span class="ir-minmax">Min ${m.min} · Max ${m.max}</span>
          `:' <span class="ir-minmax" style="color:var(--ink4)">ยังไม่ตั้ง Min/Max</span>'}
        </div>
        <div>
          <span class="loc-tag" onclick="editLoc('${m.code}')">
            <i class="ti ti-map-pin"></i>
            ${loc||'<span style="color:var(--ink4)">ยังไม่ระบุสถานที่</span>'}
          </span>
        </div>
        ${hasLotPg?`<div>
          <button class="lot-expand-btn" onclick="toggleLotSub('lot_sub_${m.code}','${m.code}')">
            <i class="ti ti-layers-subtract" style="font-size:11px"></i>
            Lot <span style="font-size:10px;color:var(--ink4)">(${allLots.length})</span>
          </button>
          <div class="lot-sub-list" id="lot_sub_${m.code}" style="display:none">${lotSubHtml}</div>
        </div>`:''}
      </div>
      <div class="ir-actions">
        ${canManageMaster() ? `
        <button class="icon-btn" onclick="editName('${m.code}')" title="แก้ไขชื่อ"><i class="ti ti-pencil"></i></button>
        <button class="icon-btn" onclick="editSubcat('${m.code}')" title="ย้ายหมวดหมู่"><i class="ti ti-folder-symlink"></i></button>
        <button class="icon-btn" onclick="moveWarehouse('${m.code}')" title="ย้ายคลัง"><i class="ti ti-arrows-transfer-up"></i></button>
        <button class="icon-btn" onclick="editStock('${m.code}')" title="สต็อก"><i class="ti ti-edit"></i></button>
        <button class="icon-btn" onclick="editMinMax('${m.code}')" title="Min/Max"><i class="ti ti-adjustments-horizontal"></i></button>
        ${WAREHOUSE_CONFIG[m.pg]?.hasSpec ? `<button class="icon-btn" onclick="editSpec('${m.code}')" title="แก้ไขสเปก"><i class="ti ti-file-description"></i></button>` : ''}
        <button class="icon-btn danger" onclick="deleteMasterItem('${m.code}')" title="ลบ"><i class="ti ti-trash"></i></button>
        ` : ''}
      </div>
    </div>`;
  }

function renderSection(items,label){
  const filtered=items.filter(m=>{
    const search=(document.getElementById('masterSearch')?.value||'').toLowerCase();
    if(search&&!m.name.toLowerCase().includes(search)&&!m.code.toLowerCase().includes(search))return false;
    return true;
  });
  if(!filtered.length)return'';
  return`<div class="master-section">
    <div class="master-section-header"><div class="master-section-title">${label} <span class="mcount">${filtered.length}</span></div></div>
    <div class="item-list">${filtered.map(itemRowHtml).join('')}</div>
  </div>`;
}

function syncLocFromSelect(pg){
  const sel=document.getElementById(pg+'-loc-select')?.value||'';
  const inp=document.getElementById(pg+'-loc');
  if(sel&&inp)inp.value=sel;
}
function syncLocFromInput(pg){
  const inp=document.getElementById(pg+'-loc')?.value||'';
  const sel=document.getElementById(pg+'-loc-select');
  if(!sel)return;
  // reset select if typed manually
  const matching=[...sel.options].find(o=>o.value===inp);
  sel.value=matching?inp:'';
}

/* ═══════════════════════════════════════════
   OFFLINE QUEUE — บันทึกเมื่อเน็ตหลุด sync อัตโนมัติเมื่อกลับออนไลน์
═══════════════════════════════════════════ */
const OFFLINE_QUEUE_KEY = 'swbd_offline_queue';

function getOfflineQueue() {
  try { return JSON.parse(localStorage.getItem(OFFLINE_QUEUE_KEY) || '[]'); }
  catch(e) { return []; }
}
function saveOfflineQueue(q) {
  localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(q));
}
function addToOfflineQueue(item) {
  const q = getOfflineQueue();
  q.push({ ...item, _queuedAt: new Date().toISOString() });
  saveOfflineQueue(q);
  showToast('บันทึกออฟไลน์สำเร็จ — รอเชื่อมต่อเน็ต', 'warn');
  updateOfflineIndicator();
}

function updateOfflineIndicator() {
  const q = getOfflineQueue();
  const el = document.getElementById('offlineIndicator');
  if (el) {
    if (q.length > 0) {
      el.style.display = 'flex';
      el.textContent = `⏳ ${q.length} รายการรอ sync`;
    } else {
      el.style.display = 'none';
    }
  }
}

async function syncOfflineQueue() {
  const q = getOfflineQueue();
  if (!q.length) return;
  const failed = [];
  for (const item of q) {
    try {
      const { _queuedAt, ...rec } = item;
      await sb.from('transactions').insert(rec);
    } catch(e) {
      failed.push(item);
    }
  }
  saveOfflineQueue(failed);
  updateOfflineIndicator();
  if (!failed.length && q.length > 0) {
    showToast(`Sync สำเร็จ ${q.length} รายการ`);
    await dbLoadItems();
    checkAlerts();
    if (curPage === 'master') renderMasterContent();
  }
}

// Sync อัตโนมัติเมื่อกลับออนไลน์
window.addEventListener('online', () => {
  showToast('เชื่อมต่อเน็ตแล้ว กำลัง sync...');
  syncOfflineQueue();
});
window.addEventListener('offline', () => {
  showToast('เน็ตหลุด — บันทึกไว้ offline', 'warn');
});

function toggleAccordion(bodyId, chevId) {
  const body = document.getElementById(bodyId);
  const chev = document.getElementById(chevId);
  if (!body) return;
  const isOpen = body.style.display !== 'none';
  body.style.display = isOpen ? 'none' : 'block';
  if (chev) chev.style.transform = isOpen ? 'rotate(-90deg)' : 'rotate(0deg)';
}

function toggleLotSub(subId,code){
  const sub=document.getElementById(subId);if(!sub)return;
  const isOpen=sub.style.display!=='none';
  if(isOpen){sub.style.display='none';return;}
  sub.style.display='block';
  if(!lotDB[code]){
    sub.innerHTML='<div class="lot-empty"><i class="ti ti-loader" style="animation:spin .8s linear infinite"></i> โหลด...</div>';
    dbLoadLotsForItem(code).then(()=>{
      const lots=lotDB[code]||[];
      const m=masterDB.find(x=>x.code===code);
      sub.innerHTML=lots.length
        ?lots.map(l=>{
            const sw=l.lot_sw?new Date(l.lot_sw).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'numeric'}):'?';
            const sp=l.lot_supplier?new Date(l.lot_supplier).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'numeric'}):'';
            const ex=l.expiry_date?new Date(l.expiry_date).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'numeric'}):'';
            const isEmpty=l.stock<=0;
            const isExpired=l.expiry_date&&new Date(l.expiry_date)<new Date();
            const noteHtml=(m&&m.pg==='raw'&&l.note)?`<span style="font-size:10px;color:var(--ink3);margin-left:8px">${l.note}</span>`:'';
            return`<div class="lot-sub-row" style="${isEmpty?'opacity:.45':''}${isExpired?';background:#fdf2f2':''}">
              <span class="lot-date" title="Lot SW">${sw}${isEmpty?' <span style="font-size:9px;color:var(--red)">หมด</span>':''}</span>
              <span class="lot-stock-val">คงเหลือ ${l.stock}</span>
              ${noteHtml}
              ${sp?`<span style="font-size:10px;color:var(--ink3);margin-left:8px" title="Lot Supplier">Sup: ${sp}</span>`:''}
              ${ex?`<span style="font-size:10px;color:${isExpired?'var(--red)':'var(--ink4)'};margin-left:8px">${isExpired?'⚠️ หมดอายุ':'หมดอายุ'}: ${ex}</span>`:''}
            </div>`;
          }).join('')
        :'<div class="lot-empty">ยังไม่มี Lot</div>';
    });
  }
}


/* ═══════════════════════════════════════════
   CSV EXPORT
═══════════════════════════════════════════ */
function escapeCsv(val) {
  const s = String(val ?? '');
  return s.includes(',') || s.includes('"') || s.includes('\n')
    ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCsv(filename, rows) {
  const bom = '\uFEFF'; // BOM สำหรับ Excel ภาษาไทย
  const csv = bom + rows.map(r => r.map(escapeCsv).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a); URL.revokeObjectURL(url);
}

/** Export รวมทุกอย่าง: stock + transactions + lots ──
 * ออกเป็น 1 ไฟล์ CSV ต่อ sheet (3 tabs แต่ CSV เป็น 1 ไฟล์ต่อ type)
 * สำหรับ full export ใช้ exportAllCsv()
 */
async function exportAllCsv() {
  showToast('กำลัง Export ข้อมูลทั้งหมด...');
  const d = new Date().toISOString().split('T')[0];

  // ── Sheet 1: Stock ──
  const stockRows = [
    ['รหัส','ชื่อรายการ','คลัง','หมวดหมู่','สต็อก','Min','Max','สถานที่จัดเก็บ'],
    ...masterDB.map(m => [m.code, m.name, WAREHOUSE_CONFIG[m.pg]?.label||m.pg, m.subcat||'', m.stock, m.min, m.max, locationDB[m.code]||''])
  ];
  downloadCsv(`sawanbondin_stock_${d}.csv`, stockRows);

  // ── Sheet 2: Transactions ──
  try {
    const { data } = await sb.from('transactions').select('*').order('created_at',{ascending:false}).limit(10000);
    if (data) {
      const txRows = [
        ['วันที่','เวลา','ประเภท','ผู้ทำรายการ','แผนก','รายการ','รหัส','คลัง','จำนวน','Lot SW','Lot Supplier','สต็อกก่อน','สต็อกหลัง','หมายเหตุ','ช่องทาง'],
        ...data.map(r => {
          const dt = new Date(r.created_at);
          return [dt.toLocaleDateString('th-TH'), dt.toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'}),
            ACTION_LABELS[r.action_type]||r.action_type, r.operator_name||'', r.department||'',
            r.item_name||'', r.item_code||'', r.pg||'', r.quantity||0,
            r.lot_sw||'', r.lot_supplier||'', r.old_stock??'', r.new_stock??'', r.note||'', r.via||''];
        })
      ];
      setTimeout(() => downloadCsv(`sawanbondin_transactions_${d}.csv`, txRows), 500);
    }
  } catch(e) { console.warn(e); }

  // ── Sheet 3: Lots ──
  try {
    const { data } = await sb.from('lots').select('*').order('item_code',{ascending:true}).order('lot_sw',{ascending:true});
    if (data) {
      const lotRows = [
        ['รหัสสินค้า','ชื่อสินค้า','Lot Sawanbondin','Lot Supplier','สต็อกคงเหลือ','สถานะ'],
        ...data.map(r => [r.item_code, r.item_name, r.lot_sw||'', r.lot_supplier||'', r.stock, parseFloat(r.stock)<=0?'หมดแล้ว':'มีสต็อก'])
      ];
      setTimeout(() => downloadCsv(`sawanbondin_lots_${d}.csv`, lotRows), 1000);
    }
  } catch(e) { console.warn(e); }

  showToast('Export สำเร็จ — ดาวน์โหลด 3 ไฟล์');
}

/** Export stock snapshot ของทุกรายการ */
function exportStockCsv() {
  const rows = [
    ['รหัส','ชื่อรายการ','คลัง','หมวดหมู่','สต็อก','Min','Max','สถานที่จัดเก็บ'],
    ...masterDB.map(m => [
      m.code, m.name,
      WAREHOUSE_CONFIG[m.pg]?.label || m.pg,
      m.subcat || '',
      m.stock, m.min, m.max,
      locationDB[m.code] || '',
    ])
  ];
  const d = new Date().toISOString().split('T')[0];
  downloadCsv(`sawanbondin_stock_${d}.csv`, rows);
}

/** Export ประวัติรายการของคลังที่กำลังดูอยู่ */
async function exportTransactionsCsv(pg) {
  // โหลดข้อมูลใหม่จาก DB เพื่อให้ครบ ไม่ใช่แค่ in-memory 60 รายการ
  showToast('กำลังโหลดข้อมูล...');
  try {
    const { data, error } = await sb.from('transactions')
      .select('*')
      .eq('pg', pg)
      .order('created_at', { ascending: false })
      .limit(5000);
    if (error) { showToast('โหลดข้อมูลไม่สำเร็จ', 'err'); return; }
    const cfg = WAREHOUSE_CONFIG[pg];
    const header = ['วันที่','เวลา','ประเภท','ผู้ทำรายการ','แผนก','รายการ','รหัส','จำนวน'];
    if (cfg.hasLot)        header.push('Lot Sawanbondin');
    if (cfg.lotSupplier)   header.push('Lot Supplier');
    header.push('หมายเหตุ','ช่องทาง');
    const rows = [header];
    for (const r of data) {
      const dt = new Date(r.created_at);
      const row = [
        dt.toLocaleDateString('th-TH'),
        dt.toLocaleTimeString('th-TH', { hour:'2-digit', minute:'2-digit' }),
        ACTION_LABELS[r.action_type] || r.action_type,
        r.operator_name || '',
        r.department || '',
        r.item_name || '',
        r.item_code || '',
        r.quantity || 0,
      ];
      if (cfg.hasLot)      row.push(r.lot_sw || '');
      if (cfg.lotSupplier) row.push(r.lot_supplier || '');
      row.push(r.note || '', r.via || '');
      rows.push(row);
    }
    const d = new Date().toISOString().split('T')[0];
    downloadCsv(`sawanbondin_${pg}_transactions_${d}.csv`, rows);
    showToast(`Export ${data.length} รายการสำเร็จ`);
  } catch(e) {
    showToast('เกิดข้อผิดพลาด: ' + e.message, 'err');
  }
}

/** Export Lot ทั้งหมดของวัตถุดิบ */
async function exportLotsCsv() {
  showToast('กำลังโหลดข้อมูล Lot...');
  try {
    const { data, error } = await sb.from('lots')
      .select('*')
      .order('item_code', { ascending: true })
      .order('lot_sw', { ascending: true });
    if (error) { showToast('โหลดข้อมูลไม่สำเร็จ', 'err'); return; }
    const rows = [
      ['รหัสสินค้า','ชื่อสินค้า','Lot Sawanbondin','Lot Supplier','สต็อกคงเหลือ','สถานะ'],
      ...data.map(r => [
        r.item_code, r.item_name,
        r.lot_sw || '',
        r.lot_supplier || '',
        r.stock,
        parseFloat(r.stock) <= 0 ? 'หมดแล้ว' : 'มีสต็อก',
      ])
    ];
    const d = new Date().toISOString().split('T')[0];
    downloadCsv(`sawanbondin_lots_${d}.csv`, rows);
    showToast(`Export ${data.length} Lot สำเร็จ`);
  } catch(e) {
    showToast('เกิดข้อผิดพลาด: ' + e.message, 'err');
  }
}

/* ═══════════════════════════════════════════
   BOOT
═══════════════════════════════════════════ */
async function boot(){
  const banner=document.createElement('div');
  banner.id='bootBanner';
  banner.style.cssText='position:fixed;bottom:16px;right:16px;background:#1a1a1c;color:#fff;padding:9px 15px;border-radius:8px;font-size:12px;z-index:999;display:flex;align-items:center;gap:7px';
  banner.innerHTML='<i class="ti ti-loader" style="animation:spin 1s linear infinite"></i> กำลังโหลดข้อมูล...';
  document.body.appendChild(banner);

  // โหลด payment suppliers
  await loadThPaymentSuppliers();

  // Load items
  const ok=await dbLoadItems();
  if(!ok){
    banner.innerHTML='<i class="ti ti-alert-circle" style="color:#e24b4a"></i> โหลดข้อมูลไม่สำเร็จ กรุณารีเฟรช';
    return;
  }

  // First-time seed
  if(masterDB.length===0&&typeof SEED_DATA!=='undefined'){
    banner.innerHTML='<i class="ti ti-loader" style="animation:spin 1s linear infinite"></i> import ข้อมูลครั้งแรก...';
    const rows=generateSeedRows();
    for(let i=0;i<rows.length;i+=50){
      await sb.from('items').upsert(rows.slice(i,i+50),{onConflict:'code'});
    }
    await dbLoadItems();
  }

  // Preload lots สำหรับ raw และ finish
  try{
    const lotCodes=masterDB.filter(m=>WAREHOUSE_CONFIG[m.pg]?.hasLot).map(m=>m.code);
    if(lotCodes.length){
      const{data}=await sb.from('lots').select('*').in('item_code',lotCodes).order('lot_sw',{ascending:true});
      if(data)data.forEach(r=>{
        if(!lotDB[r.item_code])lotDB[r.item_code]=[];
        if(!lotDB[r.item_code].find(l=>l.id===r.id))
          lotDB[r.item_code].push({id:r.id,lot_sw:r.lot_sw,lot_supplier:r.lot_supplier||'',stock:parseFloat(r.stock)||0,updated_at:r.updated_at,expiry_date:r.expiry_date||null,note:r.note||''});
      });
    }
  }catch(e){console.warn(e);}

  // Load bin locations
  await dbLoadBinLocations();

  loadBatchLS();
  document.getElementById('topbarDate').textContent=dateToday();

  // โหลด user profile (username, display_name, department)
  if(currentUser){
    const { data: profile } = await sb
      .from('user_profiles')
      .select('username,display_name,department,role')
      .eq('id', currentUser.id)
      .single();
    const displayName = profile?.display_name
      || currentUser.user_metadata?.display_name
      || currentUser.email?.split('@')[0]
      || 'User';
    const dept = profile?.department || '';
    window._operatorName = displayName;
    window._operatorDept = dept;
    window._operatorRole = profile?.role || 'staff';
    const el = document.getElementById('topbarUser');
    if (el) el.textContent = `${displayName}${dept?' · '+dept:''}`;
  }

  checkAlerts();
  WAREHOUSE_PAGES.forEach(pg=>renderWarehousePage(pg));
  renderMasterPage();
  WAREHOUSE_PAGES.forEach(pg=>renderBatchCard(pg));
  banner.remove();

  // ── Realtime channels ──
  let _realtimeDebounce = null;
  function _scheduleRerender(reason) {
    // debounce 400ms กันการ re-render ซ้ำซ้อน
    clearTimeout(_realtimeDebounce);
    _realtimeDebounce = setTimeout(() => {
      checkAlerts();
      if (curPage === 'master') renderMasterContent();
      else if (curPage.startsWith('alert-')) renderAlertGroupPage(curPage.replace('alert-',''));
      else if (WAREHOUSE_PAGES.includes(curPage)) renderWarehousePage(curPage);
      else if (curPage === 'dashboard') renderDashboardPage();
    }, 400);
  }

  // items channel
  const itemsChannel = sb.channel('items-changes');
  itemsChannel.on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, payload => {
    const row = payload.new || payload.old;
    if (!row) return;
    if (payload.eventType === 'DELETE' || row.is_active === false) {
      masterDB = masterDB.filter(m => m.code !== (row.code || payload.old?.code));
    } else if (payload.eventType === 'INSERT') {
      if (!masterDB.find(m => m.code === row.code)) {
        masterDB.push({
          code:row.code, name:row.name, pg:row.pg||'', subcat:row.subcat||'',
          stock:parseFloat(row.stock)||0, min:parseFloat(row.min_stock)||0,
          max:parseFloat(row.max_stock)||0, seq:row.seq||0,
        });
      }
    } else if (payload.eventType === 'UPDATE') {
      const m = masterDB.find(x => x.code === row.code);
      if (m) {
        m.stock = parseFloat(row.stock)||0;
        m.min   = parseFloat(row.min_stock)||0;
        m.max   = parseFloat(row.max_stock)||0;
        m.name  = row.name || m.name;
        if (row.note) locationDB[row.code] = row.note;
      }
    }
    _scheduleRerender('items');
  }).subscribe(status => {
    if (status === 'CHANNEL_ERROR') console.warn('items-changes channel error');
  });

  // transactions channel
  let _txDebounce = {};
  const txChannel = sb.channel('tx-changes');
  txChannel.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'transactions' }, async payload => {
    const pg = payload.new?.pg;
    if (!pg || !WAREHOUSE_PAGES.includes(pg)) return;
    // debounce per pg
    clearTimeout(_txDebounce[pg]);
    _txDebounce[pg] = setTimeout(async () => {
      const recs = await dbLoadTransactions(pg);
      if (recs) txState[pg].records = recs;
      if (curPage === pg) renderHistory(pg,1);
    }, 600);
  }).subscribe();

  // lots channel
  const lotsChannel = sb.channel('lots-changes');
  lotsChannel.on('postgres_changes', { event: '*', schema: 'public', table: 'lots' }, payload => {
    const row = payload.new || payload.old;
    if (!row?.item_code) return;
    const code = row.item_code;
    if (payload.eventType === 'DELETE') {
      if (lotDB[code]) lotDB[code] = lotDB[code].filter(l => l.id !== payload.old.id);
    } else if (payload.eventType === 'INSERT') {
      if (!lotDB[code]) lotDB[code] = [];
      if (!lotDB[code].find(l => l.id === row.id)) {
        lotDB[code].push({
          id:row.id, lot_sw:row.lot_sw, lot_supplier:row.lot_supplier||'',
          stock:parseFloat(row.stock)||0, updated_at:row.updated_at,
          expiry_date:row.expiry_date||null,
        });
      }
    } else if (payload.eventType === 'UPDATE') {
      if (lotDB[code]) {
        const lot = lotDB[code].find(l => l.id === row.id);
        if (lot) {
          lot.stock = parseFloat(row.stock)||0;
          lot.updated_at = row.updated_at;
          if (row.expiry_date) lot.expiry_date = row.expiry_date;
        }
      }
    }
    // อัปเดต lot sub ที่เปิดอยู่เท่านั้น ไม่ re-render ทั้งหน้า
    const subEl = document.getElementById(`lot_sub_${code}`);
    if (subEl && subEl.style.display !== 'none') {
      const lots = (lotDB[code]||[]);
      const active = lots.filter(l=>l.stock>0);
      const zero   = lots.filter(l=>l.stock<=0);
      subEl.innerHTML = lots.length
        ? [...active,...zero].map(l=>{
            const sw = l.lot_sw ? new Date(l.lot_sw).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'numeric'}) : '?';
            const sp = l.lot_supplier ? new Date(l.lot_supplier).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'numeric'}) : '';
            const ex = l.expiry_date ? new Date(l.expiry_date).toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'numeric'}) : '';
            const isEmpty = l.stock <= 0;
            const isExp   = l.expiry_date && new Date(l.expiry_date) < new Date();
            return`<div class="lot-sub-row" style="${isEmpty?'opacity:.45':''}${isExp?';background:#fdf2f2':''}">
              <span class="lot-date">${sw}${isEmpty?' <span style="font-size:9px;color:var(--red)">หมด</span>':''}</span>
              <span class="lot-stock-val">คงเหลือ ${l.stock}</span>
              ${sp?`<span style="font-size:10px;color:var(--ink3);margin-left:8px">Sup: ${sp}</span>`:''}
              ${ex?`<span style="font-size:10px;color:${isExp?'var(--red)':'var(--ink4)'};margin-left:8px">${isExp?'⚠️ หมดอายุ':'หมดอายุ'}: ${ex}</span>`:''}
            </div>`;
          }).join('')
        : '<div class="lot-empty">ยังไม่มี Lot</div>';
    }
  }).subscribe();

  // ── Auto-refresh ทุก 10 นาที (fallback เท่านั้น ไม่ใช่ realtime หลัก) ──
  let _autoRefreshTimer = null;
  function scheduleAutoRefresh() {
    clearTimeout(_autoRefreshTimer);
    _autoRefreshTimer = setTimeout(async () => {
      await dbLoadItems();
      checkAlerts();
      if (curPage === 'master') renderMasterContent();
      else if (WAREHOUSE_PAGES.includes(curPage)) {
        const recs = await dbLoadTransactions(curPage);
        if (recs) { txState[curPage].records = recs; renderHistory(curPage); }
      }
      scheduleAutoRefresh(); // วนซ้ำ
    }, 10 * 60 * 1000);
  }
  scheduleAutoRefresh();

  // หยุด auto-refresh เมื่อ tab ไม่ active เพื่อลด noise
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearTimeout(_autoRefreshTimer);
    } else {
      // กลับมา active — refresh ทันทีครั้งเดียว แล้ววน schedule ใหม่
      dbLoadItems().then(() => { checkAlerts(); scheduleAutoRefresh(); });
    }
  });
}

// Start with auth
initAuth();

/* ═══════════════════════════════════════════
   STOCK COUNT MODULE — ตรวจนับสต็อก Tea House
═══════════════════════════════════════════ */

let scPg     = 'finish';
let scSearch = '';
let scData   = {};   // { code: actualStock }
let scStatus = {};   // { code: 'pending'|'preparing'|'ready' }

const SC_STATUS_OPTS = {
  pending:    { label: 'ยังไม่ได้ดำเนินการ', color: 'var(--ink4)' },
  preparing:  { label: 'กำลังจัดเตรียม',     color: '#e8a23a' },
  ready:      { label: 'จัดเตรียมเรียบร้อย', color: 'var(--green)' },
};

// กลุ่มคลัง Tea House
const SC_GROUPS = {
  finish:   'สินค้าสำเร็จรูป',
  raw:      'วัตถุดิบ',
  equip_th: 'อุปกรณ์',
};

async function dbSaveStockCount(rows) {
  const { error } = await sb.from('stock_counts').insert(rows);
  if (error) { console.error('dbSaveStockCount:', error); return false; }
  return true;
}

async function renderStockCountPage() {
  const div = document.getElementById('page-stockcount');
  if (!div) return;

  const today = new Date().toLocaleDateString('th-TH',{weekday:'long',day:'2-digit',month:'long',year:'numeric'});

  const finishItems = masterDB.filter(m => m.pg==='finish' && m.is_active!==false);
  const store2Items = masterDB.filter(m => m.pg==='teahouse' && m.is_active!==false);
  const allItems    = [...finishItems, ...store2Items];

  const counted  = allItems.filter(m=>scData[m.code]!==undefined).length;

  const copyFinish = () => {
    const lines = ['ตรวจนับสินค้าสำเร็จรูป '+today,''];
    const byLoc = {};
    finishItems.forEach(m=>{ const loc=locationDB[m.code]||'ยังไม่ระบุ'; if(!byLoc[loc])byLoc[loc]=[]; byLoc[loc].push(m); });
    Object.entries(byLoc).forEach(([loc,ms])=>{
      lines.push('── '+loc+' ──');
      ms.forEach((m,i)=>lines.push((i+1)+'. '+m.name+' (ระบบ: '+m.stock+') จริง: ___'));
      lines.push('');
    });
    navigator.clipboard.writeText(lines.join('\n')).then(()=>showToast('คัดลอกรายการสินค้าแล้ว'));
  };

  const copyStore2 = () => {
    const lines = ['ตรวจนับ Stock Store '+today,''];
    store2Items.forEach((m,i)=>lines.push((i+1)+'. '+m.name+' (ระบบ: '+m.stock+') จริง: ___'));
    navigator.clipboard.writeText(lines.join('\n')).then(()=>showToast('คัดลอกรายการ Store แล้ว'));
  };

  function buildLocGroups(items) {
    if (!items.length) return '';
    const filtered = scSearch ? items.filter(m=>m.name.toLowerCase().includes(scSearch.toLowerCase())) : items;
    const byLoc = {};
    filtered.forEach(m => {
      const loc = locationDB[m.code] || 'ยังไม่ระบุพิกัด';
      if (!byLoc[loc]) byLoc[loc] = [];
      byLoc[loc].push(m);
    });

    return Object.entries(byLoc).map(([loc, locItems]) => {
      const rows = locItems.map(m => {
        const actual  = scData[m.code];
        const hasVal  = actual !== undefined;
        const isLow   = hasVal && actual < m.stock;
        const inpStyle = hasVal
          ? (isLow ? 'border:0.5px solid #b03030;background:#fdf0f0' : 'border:0.5px solid #2d6a4f;background:#edf5f0')
          : 'border:0.5px solid var(--line);background:var(--surface)';
        return `<div style="display:grid;grid-template-columns:1fr 60px 70px;padding:9px 14px;border-bottom:0.5px solid var(--line);align-items:center;gap:8px">
          <div>
            <div style="font-size:12px;font-weight:500">${m.name}</div>
            <div style="font-size:10px;color:var(--ink4)">${m.code}</div>
          </div>
          <div style="text-align:right;font-size:12px;font-weight:500;color:var(--ink4)">${m.stock}</div>
          <input type="number" min="0" step="0.01" inputmode="decimal" placeholder="—"
            value="${hasVal?actual:''}"
            style="padding:4px 8px;border-radius:6px;font-size:12px;text-align:right;width:100%;${inpStyle};outline:none;font-family:inherit"
            oninput="scSetVal('${m.code}',this.value);const v=parseFloat(this.value);if(!isNaN(v)){this.style.border=v<${m.stock}?'0.5px solid #b03030':'0.5px solid #2d6a4f';this.style.background=v<${m.stock}?'#fdf0f0':'#edf5f0';}else{this.style.border='0.5px solid var(--line)';this.style.background='var(--surface)'}"
            onkeydown="scNavRow(event,'${m.code}','${locItems.map(i=>i.code).join(',')}')">
        </div>`;
      }).join('');

      const locCounted = locItems.filter(m=>scData[m.code]!==undefined).length;
      const locDone    = locCounted === locItems.length && locItems.length > 0;

      return `<div style="margin-bottom:0;border-bottom:0.5px solid var(--line)">
        <div style="padding:7px 14px;background:var(--s2);border-bottom:0.5px solid var(--line);display:flex;align-items:center;justify-content:space-between;cursor:pointer"
          onclick="const b=this.nextElementSibling;b.style.display=b.style.display==='none'?'':'none'">
          <div style="display:flex;align-items:center;gap:7px;font-size:11px;font-weight:500;color:var(--ink4)">
            <i class="ti ti-map-pin" style="font-size:11px"></i>${loc}
          </div>
          <div style="display:flex;align-items:center;gap:6px">
            <span style="font-size:10px;color:var(--ink4)">${locCounted}/${locItems.length}</span>
            ${locDone?'<span style="font-size:9px;padding:1px 6px;border-radius:8px;background:#edf5f0;color:#2d6a4f;border:0.5px solid #2d6a4f">ครบแล้ว</span>':''}
          </div>
        </div>
        <div>
          <div style="display:grid;grid-template-columns:1fr 60px 70px;padding:4px 14px;font-size:9px;color:var(--ink4);border-bottom:0.5px solid var(--line);background:var(--s2)">
            <span>รายการ</span><span style="text-align:right">ระบบ</span><span style="text-align:right">จริง</span>
          </div>
          ${rows}
        </div>
      </div>`;
    }).join('');
  }

  function buildSection(pg, label, items, saveFn) {
    const cnt     = items.filter(m=>scData[m.code]!==undefined).length;
    const locHtml = buildLocGroups(items);
    return `<div style="border:0.5px solid var(--line);border-radius:12px;overflow:hidden;margin-bottom:14px">
      <div style="padding:9px 14px;background:var(--s2);border-bottom:0.5px solid var(--line);display:flex;align-items:center;justify-content:space-between">
        <div style="display:flex;align-items:center;gap:8px">
          <i class="ti ${pg==='finish'?'ti-package':'ti-building-warehouse'}" style="font-size:13px;color:var(--ink4)"></i>
          <span style="font-size:12px;font-weight:500">${label}</span>
          <span style="font-size:10px;color:var(--ink4)">${cnt}/${items.length} นับแล้ว</span>
        </div>
        <div style="display:flex;gap:5px">
          <button class="btn btn-sm" onclick="${pg==='finish'?'scCopyFinish()':'scCopyStore2()'}" style="font-size:10px">
            <i class="ti ti-copy"></i>
          </button>
          <button class="btn btn-sm btn-primary" onclick="${saveFn}" style="font-size:10px">
            <i class="ti ti-check"></i> บันทึก (${cnt})
          </button>
        </div>
      </div>
      ${locHtml||`<div style="padding:24px;text-align:center;font-size:11px;color:var(--ink4)">ไม่พบรายการค่ะ</div>`}
      <div style="padding:8px 14px;background:var(--s2);border-top:0.5px solid var(--line);display:flex;justify-content:flex-end">
        <button class="btn btn-sm btn-primary" onclick="${saveFn}" style="font-size:11px">
          <i class="ti ti-check"></i> บันทึก${pg==='finish'?'สินค้าสำเร็จรูป':'Stock Store'} (${cnt})
        </button>
      </div>
    </div>`;
  }

  div.innerHTML = `
    <div class="page-header">
      <div><div class="page-title">ตรวจนับสต็อก</div>
        <div class="page-sub">${today}</div></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn btn-sm" onclick="renderScHistoryPage()" style="font-size:11px">
          <i class="ti ti-history"></i> ประวัติ
        </button>
        <button class="btn btn-sm" onclick="renderStockCountPage()" style="font-size:11px">
          <i class="ti ti-refresh"></i>
        </button>
      </div>
    </div>

    <div style="display:flex;gap:8px;margin-bottom:14px">
      <div class="card" style="flex:1;padding:8px 12px;text-align:center">
        <div style="font-size:18px;font-weight:500">${allItems.length}</div>
        <div style="font-size:10px;color:var(--ink4);margin-top:1px">ทั้งหมด</div>
      </div>
      <div class="card" style="flex:1;padding:8px 12px;text-align:center">
        <div style="font-size:18px;font-weight:500;color:var(--acc)">${counted}</div>
        <div style="font-size:10px;color:var(--ink4);margin-top:1px">นับแล้ว</div>
      </div>
      <div class="card" style="flex:1;padding:8px 12px;text-align:center">
        <div style="font-size:18px;font-weight:500">${allItems.length-counted}</div>
        <div style="font-size:10px;color:var(--ink4);margin-top:1px">ยังไม่นับ</div>
      </div>
    </div>

    <div style="margin-bottom:12px">
      <input class="fi" placeholder="ค้นหาทุกคลัง..." value="${scSearch}"
        oninput="scSearch=this.value;renderStockCountPage()" style="max-width:260px;font-size:11px">
    </div>

    ${buildSection('finish','สินค้าสำเร็จรูป',finishItems,"scSavePg('finish')")}
    ${buildSection('teahouse','Stock Store',store2Items,"scSavePg('teahouse')")}`;

  // bind copy functions
  window.scCopyFinish = copyFinish;
  window.scCopyStore2 = copyStore2;
}

async function scSavePg(pg) {
  const items = masterDB.filter(m=>m.pg===pg&&m.is_active!==false);
  const rows  = items.filter(m=>scData[m.code]!==undefined);
  if (!rows.length) { showToast('ยังไม่ได้กรอกจำนวนค่ะ','err'); return; }
  for (const m of rows) {
    const actual = parseFloat(scData[m.code])||0;
    await sb.from('items').update({ stock: actual, updated_at: new Date().toISOString() }).eq('code', m.code);
    const mi = masterDB.find(x=>x.code===m.code); if(mi) mi.stock = actual;
  }
  showToast(`บันทึก ${rows.length} รายการแล้วค่ะ`);
}

function scSetVal(code, val) {
  const v = val === '' ? undefined : parseFloat(val);
  if (v === undefined) delete scData[code];
  else scData[code] = v;
}

function scSetStatus(code, status) {
  scStatus[code] = status;
  // บันทึกสถานะลง DB ทันที
  sb.from('items').update({ count_status: status }).eq('code', code);
}

async function scReceive(code) {
  const m = masterDB.find(x => x.code === code);
  const actual = scData[code];
  if (!m || actual === undefined) { showToast('กรุณากรอกยอดจริงก่อน', 'err'); return; }
  const diff = actual - m.stock;
  if (diff === 0) { showToast('ยอดตรงกันอยู่แล้ว ไม่ต้องปรับ'); return; }
  if (!confirm(`ปรับ stock "${m.name}" จาก ${m.stock} → ${actual} (${diff>0?'+':''}${diff}) ยืนยันไหม?`)) return;

  // ปรับ stock ตรงๆ
  const { error } = await sb.from('items').update({ stock: actual }).eq('code', code);
  if (error) { showToast('ปรับ stock ไม่สำเร็จ', 'err'); return; }

  // บันทึก transaction
  await dbInsertTransaction({
    item_code: code, item_name: m.name, pg: m.pg,
    action_type: diff > 0 ? 'receive' : 'withdraw',
    quantity: Math.abs(diff),
    operator_name: window._operatorName || '',
    note: `ปรับจากตรวจนับ: ระบบ ${m.stock} → จริง ${actual}`,
    via: 'manual'
  });

  m.stock = actual;
  scStatus[code] = 'ready';
  delete scData[code];
  showToast(`ปรับ stock "${m.name}" เป็น ${actual} แล้ว`);
  renderStockCountPage();
}

async function scSave() {
  const items = masterDB.filter(m => m.pg === scPg);
  const rows  = [];
  items.forEach(m => {
    if (scData[m.code] === undefined) return;
    rows.push({
      item_code: m.code, item_name: m.name, pg: m.pg,
      system_stock: m.stock, actual_stock: scData[m.code],
      status: scStatus[m.code] || 'pending',
      note: '', counted_by: window._operatorName || '',
    });
  });
  if (!rows.length) { showToast('กรุณากรอกยอดจริงก่อน', 'err'); return; }
  const ok = await dbSaveStockCount(rows);
  if (ok) {
    showToast(`บันทึกผลตรวจนับ ${rows.length} รายการ`);
    scData = {};
    renderStockCountPage();
  }
}

function scSetNote(code, val) { scData[code+'_note'] = val; }

function scSwitchPg(pg) { scPg = pg; scData = {}; scStatus = {}; renderStockCountPage(); }

function scClearAll() {
  scData = {}; scStatus = {}; renderStockCountPage();
}

function scExportCSV() {
  const cfg   = WAREHOUSE_CONFIG[scPg];
  const items = masterDB.filter(m => m.pg === scPg);
  const date  = new Date().toLocaleDateString('th-TH',{day:'2-digit',month:'2-digit',year:'numeric'});
  const rows  = [['รายการ','พิกัด','ยอดระบบ','ยอดจริง','ผลต่าง','สถานะ']];
  items.forEach(m => {
    const actual = scData[m.code];
    const diff   = actual !== undefined ? actual - m.stock : '';
    const status = scStatus[m.code] ? SC_STATUS_OPTS[scStatus[m.code]]?.label : 'ยังไม่ได้ดำเนินการ';
    rows.push([m.name, locationDB[m.code]||'—', m.stock, actual??'', diff, status]);
  });
  const csv = rows.map(r => r.join(',')).join('\n');
  const a = document.createElement('a');
  a.href = 'data:text/csv;charset=utf-8,\uFEFF' + encodeURIComponent(csv);
  a.download = `ตรวจนับ_${cfg?.label||scPg}_${date.replace(/\//g,'-')}.csv`;
  a.click();
}

/* ── Override switchPage ── */
const _scOrigSwitch = switchPage;
switchPage = async function(p) {
  const alertGroupPages = ALERT_GROUPS ? Object.keys(ALERT_GROUPS).map(g=>'alert-'+g) : [];
  const allPages = [...WAREHOUSE_PAGES, 'master', 'stockcount', 'dashboard', 'daily-withdraw', 'daily-stockcount', 'booth-borrow', 'suppliers', ...alertGroupPages];

  // ถ้า page ไม่มีใน allPages ให้ไปหน้าแรก
  if (!allPages.includes(p)) p = WAREHOUSE_PAGES[0] || 'master';

  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.querySelector(`[data-page="${p}"]`)?.classList.add('active');
  allPages.forEach(pg => {
    const el = document.getElementById('page-' + pg);
    if (el) el.className = pg === p ? 'page-visible' : 'page-hidden';
  });
  curPage = p;

  if (p === 'stockcount') {
    await renderStockCountPage();
  } else if (p === 'daily-withdraw') {
    await renderDailyWithdrawPage();
  } else if (p === 'daily-stockcount') {
    await renderDailyStockcountPage();
  } else if (p === 'booth-borrow') {
    await renderBoothBorrowPage();
  } else if (p === 'suppliers') {
    await renderThSuppliersPage();
  } else if (p.startsWith('alert-')) {
    renderAlertGroupPage(p.replace('alert-',''));
  } else {
    _scOrigSwitch(p);
  }
};

/* ═══════════════════════════════════════════
   DAILY WITHDRAW MODULE — เบิกประจำวัน
═══════════════════════════════════════════ */

let dwItems = [];
let dwTab = 'finish';

const DW_STATUS = {
  pending:    { label:'รอดำเนินการ',  color:'var(--ink4)' },
  preparing:  { label:'กำลังเตรียม', color:'#7a5900' },
  ready:      { label:'จัดเตรียมแล้ว', color:'#013c58' },
};

const DW_GROUPS = {
  finish: { label:'สินค้าสำเร็จรูป', pgs:['finish'] },
  store2: { label:'Store 2',         pgs:['teahouse'] },
};

async function dbLoadDailyWithdrawals() {
  const { data } = await sb.from('daily_withdrawals')
    .select('*')
    .neq('status', 'received')
    .order('pg').order('item_name');
  dwItems = data || [];

  // restore _lotId และ _lotSw จาก DB สำหรับรายการที่เตรียมแล้ว
  dwItems.forEach(x => {
    if (x.factory_lot_id) x._lotId = x.factory_lot_id;
    if (x.factory_lot_sw) x._lotSw = x.factory_lot_sw;
  });

  // ลบรายการที่ stock กลับมาเกิน min แล้ว (ป้องกันค้างโดยไม่จำเป็น)
  const toDelete = dwItems.filter(x => {
    const m = masterDB.find(i=>i.code===x.item_code);
    return m && m.stock > (m.min||0);
  });
  if (toDelete.length) {
    await sb.from('daily_withdrawals').delete().in('id', toDelete.map(x=>x.id));
    dwItems = dwItems.filter(x => !toDelete.find(d=>d.id===x.id));
  }
}

async function dbGenerateDailyList() {
  const today = new Date().toISOString().split('T')[0];

  // ดึงรายการค้างทั้งหมดที่ยังไม่ received
  const { data: carried } = await sb.from('daily_withdrawals')
    .select('*').neq('status','received');
  const carriedByCode = {};
  (carried||[]).forEach(x => {
    if (!carriedByCode[x.item_code]) carriedByCode[x.item_code] = [];
    carriedByCode[x.item_code].push(x);
  });

  const pgs = ['finish', 'teahouse'];
  const needWithdraw = masterDB.filter(m =>
    pgs.includes(m.pg) && m.is_active !== false && (m.stock <= (m.min||0) || m.stock === 0) && m.max > 0
  );

  for (const m of needWithdraw) {
    const existing = carriedByCode[m.code] || [];
    const newQty = Math.max(0, (m.max||0) - m.stock);  // แนะนำ = Max - stock

    if (existing.length === 0) {
      // ไม่มีรายการเลย สร้างใหม่
      await sb.from('daily_withdrawals').insert({
        date: today, item_code: m.code, item_name: m.name, pg: m.pg,
        current_stock: m.stock, max_stock: m.max||0,
        suggested_qty: newQty, status: 'pending',
      });
    } else {
      const latest = existing.sort((a,b) => new Date(b.created_at)-new Date(a.created_at))[0];
      if (latest.date !== today) {
        // ค้างจากวันก่อน → อัปเดตวันที่ แต่ไม่บวกยอดเพิ่ม คง suggested_qty เดิม
        await sb.from('daily_withdrawals').update({
          date: today,
          current_stock: m.stock,
          updated_at: new Date().toISOString(),
        }).eq('id', latest.id);

        // ลบรายการซ้ำถ้ามี
        if (existing.length > 1) {
          const oldIds = existing.filter(x=>x.id!==latest.id).map(x=>x.id);
          await sb.from('daily_withdrawals').delete().in('id', oldIds);
        }
      }
    }
  }

  await dbLoadDailyWithdrawals();
}

async function dwSetStatus(id, status) {
  await sb.from('daily_withdrawals').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
  const item = dwItems.find(x => x.id === id);
  if (item) item.status = status;
}

async function dwSetNote(id, note) {
  await sb.from('daily_withdrawals').update({ note, updated_at: new Date().toISOString() }).eq('id', id);
  const item = dwItems.find(x => x.id === id);
  if (item) item.note = note;
}

async function dwSetPreparerNote(id, note) {
  await sb.from('daily_withdrawals').update({ preparer_note: note||null, updated_at: new Date().toISOString() }).eq('id', id);
  const item = dwItems.find(x=>x.id===id);
  if (item) item.preparer_note = note;
}

async function dwSetSuggestedQty(id, val) {
  const qty = val === '' ? null : parseFloat(val);
  await sb.from('daily_withdrawals').update({ suggested_qty: qty }).eq('id', id);
  const item = dwItems.find(x => x.id === id);
  if (item) item.suggested_qty = qty;
}

async function dwSetPreparedQty(id, val) {
  const qty = val === '' ? null : parseFloat(val);
  await sb.from('daily_withdrawals').update({ prepared_qty: qty, updated_at: new Date().toISOString() }).eq('id', id);
  const item = dwItems.find(x => x.id === id);
  if (item) item.prepared_qty = qty;
}

async function dwDeleteItem(id) {
  await sb.from('daily_withdrawals').delete().eq('id', id);
  dwItems = dwItems.filter(x => x.id !== id);
  renderDailyWithdrawPage();
}

async function dwReceive(id) {
  const item = dwItems.find(x => x.id === id);
  if (!item) return;
  const recvQty = item._recvQty !== undefined ? item._recvQty : (item.prepared_qty !== null && item.prepared_qty !== undefined ? item.prepared_qty : (item.suggested_qty||0));
  if (recvQty === undefined || recvQty === null) { showToast('กรุณากรอกจำนวนรับเข้าก่อนค่ะ','err'); return; }

  const lotId = item._lotId || null;
  const lotSw = item._lotSw || null;
  await dwDoReceive(id, item, recvQty, lotId, lotSw);
}

// cache lots จาก Factory แยกตาม item_code
let dwFactoryLots = {}; // { item_code: [{id, lot_sw, stock, ...}] }

async function dwLoadFactoryLots(itemCodes) {
  if (!itemCodes.length) return;
  // ดึงชื่อสินค้าจาก Tea House masterDB
  const names = itemCodes.map(code => {
    const m = masterDB.find(x=>x.code===code);
    return m?.name || null;
  }).filter(Boolean);
  if (!names.length) return;

  // ดึง factory items ที่ชื่อตรงกัน
  const { data: fItems } = await sbFactory.from('items')
    .select('code, name')
    .eq('pg', 'finish')
    .in('name', names);
  if (!fItems?.length) return;

  const fCodes = fItems.map(x=>x.code);
  const { data: lots } = await sbFactory.from('lots')
    .select('id, item_code, lot_sw, lot_supplier, stock, weight_kg, bag_number, bag_total')
    .in('item_code', fCodes)
    .gt('stock', 0)
    .order('lot_sw', { ascending: true });

  // map กลับโดยใช้ชื่อ — dwFactoryLots[th_item_code] = [lots...]
  dwFactoryLots = {};
  (lots||[]).forEach(lot => {
    const fItem = fItems.find(x=>x.code===lot.item_code);
    if (!fItem) return;
    // หา TH item_code จากชื่อ
    const thItem = masterDB.find(x=>x.pg==='finish' && x.name===fItem.name);
    if (!thItem) return;
    if (!dwFactoryLots[thItem.code]) dwFactoryLots[thItem.code] = [];
    dwFactoryLots[thItem.code].push({ ...lot, factory_code: fItem.code });
  });
}

function dwSetLot(itemId, lotId, lotSw) {
  const item = dwItems.find(x=>x.id===itemId);
  if (item) { item._lotId = parseInt(lotId)||null; item._lotSw = lotSw||null; }
}

async function dwShowLotPicker(id, item, recvQty) {
  document.getElementById('dw-lot-modal')?.remove();

  // ดึง lots จาก Factory ที่ตรง item_code และมี stock > 0
  const { data: lots } = await sbFactory.from('lots')
    .select('id, lot_sw, lot_supplier, stock, weight_kg, bag_number, bag_total')
    .eq('item_code', item.item_code)
    .gt('stock', 0)
    .order('lot_sw', { ascending: true });

  const modal = document.createElement('div');
  modal.className = 'modal-wrap show';
  modal.id = 'dw-lot-modal';

  const lotRows = lots?.length ? lots.map(lot => {
    const bagInfo = lot.bag_number ? ` · ถุง ${lot.bag_number}/${lot.bag_total}` : '';
    const weightInfo = lot.weight_kg ? ` · ${lot.weight_kg} กก.` : '';
    return `<div onclick="dwSelectLot(${lot.id},'${lot.lot_sw}',${lot.stock},this)"
      style="padding:10px 14px;cursor:pointer;border-bottom:0.5px solid var(--line);display:flex;align-items:center;justify-content:space-between"
      onmouseover="this.style.background='var(--s2)'" onmouseout="if(!this.classList.contains('sel'))this.style.background=''">
      <div>
        <div style="font-size:12px;font-weight:500">Lot ${lot.lot_sw}${bagInfo}</div>
        <div style="font-size:10px;color:var(--ink4)">${lot.lot_supplier||''}${weightInfo}</div>
      </div>
      <div style="text-align:right;font-size:13px;font-weight:500;color:var(--acc)">${lot.stock.toLocaleString()}</div>
    </div>`;
  }).join('') : `<div style="padding:20px;text-align:center;color:var(--ink4)">ไม่พบ Lot ใน Factory</div>`;

  modal.innerHTML = `<div class="modal" style="max-width:440px;width:95%">
    <div class="card-title" style="margin-bottom:12px;padding-bottom:8px;border-bottom:1px solid var(--line)">
      <div class="card-title-left">
        <div style="font-size:13px;font-weight:500">เลือก Lot จาก Factory</div>
        <div style="font-size:11px;color:var(--ink4);margin-top:2px">${item.item_name} · รับเข้า ${recvQty}</div>
      </div>
      <button class="btn btn-sm" onclick="document.getElementById('dw-lot-modal').remove()">ยกเลิก</button>
    </div>
    <div style="border:0.5px solid var(--line);border-radius:8px;overflow:hidden;max-height:280px;overflow-y:auto;margin-bottom:12px">
      <div style="display:grid;grid-template-columns:1fr auto;padding:5px 14px;font-size:10px;color:var(--ink4);background:var(--s2);border-bottom:0.5px solid var(--line)">
        <span>Lot / ซัพพลายเออร์</span><span>Stock Factory</span>
      </div>
      ${lotRows}
    </div>
    <div id="dw-lot-selected" style="display:none;background:var(--s2);border:0.5px solid var(--line);border-radius:8px;padding:8px 12px;margin-bottom:10px">
      <div style="font-size:11px;color:var(--ink4)">Lot ที่เลือก</div>
      <div style="font-size:13px;font-weight:500" id="dw-lot-sel-label">—</div>
    </div>
    <input type="hidden" id="dw-lot-sel-id">
    <input type="hidden" id="dw-lot-sel-sw">
    <input type="hidden" id="dw-lot-sel-stock">
    <div style="display:flex;gap:8px;justify-content:flex-end;padding-top:10px;border-top:0.5px solid var(--line)">
      <button class="btn btn-sm" onclick="document.getElementById('dw-lot-modal').remove()">ยกเลิก</button>
      <button class="btn btn-primary btn-sm" onclick="dwConfirmLotReceive(${id},${recvQty})">
        <i class="ti ti-check"></i> ยืนยันรับเข้า
      </button>
    </div>
  </div>`;
  document.body.appendChild(modal);
}

function dwSelectLot(lotId, lotSw, lotStock, el) {
  document.querySelectorAll('#dw-lot-modal [onclick^="dwSelectLot"]').forEach(e => {
    e.style.background = '';
    e.classList.remove('sel');
  });
  el.style.background = 'var(--s2)';
  el.classList.add('sel');
  document.getElementById('dw-lot-sel-id').value = lotId;
  document.getElementById('dw-lot-sel-sw').value = lotSw;
  document.getElementById('dw-lot-sel-stock').value = lotStock;
  document.getElementById('dw-lot-sel-label').textContent = `Lot ${lotSw} (Stock ${lotStock.toLocaleString()})`;
  document.getElementById('dw-lot-selected').style.display = 'block';
}

async function dwConfirmLotReceive(id, recvQty) {
  const lotId    = parseInt(document.getElementById('dw-lot-sel-id')?.value);
  const lotSw    = document.getElementById('dw-lot-sel-sw')?.value;
  const lotStock = parseFloat(document.getElementById('dw-lot-sel-stock')?.value||'0');
  if (!lotId) { showToast('กรุณาเลือก Lot ก่อนค่ะ','err'); return; }
  if (recvQty > lotStock) {
    if (!confirm(`จำนวนรับ (${recvQty}) มากกว่า stock Lot นี้ (${lotStock}) ยืนยันต่อไหมคะ?`)) return;
  }
  document.getElementById('dw-lot-modal')?.remove();
  const item = dwItems.find(x=>x.id===id);
  if (!item) return;
  await dwDoReceive(id, item, recvQty, lotId, lotSw);
}

async function dwDoReceive(id, item, recvQty, lotId, lotSw) {
  // รายการพิเศษที่ไม่ต้องตัด/บวก stock ใดเลย
  const NO_STOCK_CODES = ['SWBD_TH_0293'];

  if (!NO_STOCK_CODES.includes(item.item_code)) {
    if (item.pg === 'finish') {
      // หา factory_code จาก item_factory_map
      const { data: mapRow } = await sb.from('item_factory_map').select('factory_code').eq('th_code', item.item_code).single();
      const factoryCode = mapRow?.factory_code;
      const todayTH = new Date().toLocaleDateString('th-TH',{day:'2-digit',month:'long',year:'numeric'});
      const dwNote = `เบิกประจำวัน Tea House วันที่ ${todayTH}`;
      if (lotId && factoryCode) {
        const { data: lot } = await sbFactory.from('lots').select('id,stock,item_code').eq('id', lotId).single();
        if (lot) {
          const newLotStock = Math.max(0, lot.stock - recvQty);
          await sbFactory.from('lots').update({ stock: newLotStock }).eq('id', lotId);
          const { data: fItem } = await sbFactory.from('items').select('code,stock,name,unit').eq('code', factoryCode).single();
          if (fItem) {
            const newFactoryStock = Math.max(0, fItem.stock - recvQty);
            await sbFactory.from('items').update({ stock: newFactoryStock }).eq('code', factoryCode);
            await sbFactory.from('transactions').insert({
              item_code: factoryCode, item_name: fItem.name, pg: 'finish',
              action_type: 'withdraw', quantity: recvQty,
              old_stock: fItem.stock, new_stock: newFactoryStock,
              operator_name: 'Tea House', department: 'Tea House',
              note: dwNote, via: 'batch', lot_id: lotId,
              created_at: new Date().toISOString()
            });
          }
        }
      } else if (factoryCode && !lotId) {
        // ไม่มี lot แต่มี mapping — หัก Factory stock ตรงๆ
        const { data: fItem } = await sbFactory.from('items').select('code,stock,name,unit').eq('code', factoryCode).single();
        if (fItem) {
          const newFactoryStock = Math.max(0, fItem.stock - recvQty);
          await sbFactory.from('items').update({ stock: newFactoryStock }).eq('code', factoryCode);
          await sbFactory.from('transactions').insert({
            item_code: factoryCode, item_name: fItem.name, pg: 'finish',
            action_type: 'withdraw', quantity: recvQty,
            old_stock: fItem.stock, new_stock: newFactoryStock,
            operator_name: 'Tea House', department: 'Tea House',
            note: dwNote, via: 'batch',
            created_at: new Date().toISOString()
          });
        }
      }
      // ใช้ RPC เพื่ออัปเดตทั้ง items.stock และสร้าง/อัปเดต lot
      const recvDate = new Date().toISOString().slice(0,10); // YYYY-MM-DD
      const rpcRes = await dbAdjustStockWithLot(item.item_code, 'receive', recvQty, {
        lotSW: recvDate,
        name: item.item_name || item.item_code
      });
      if (!rpcRes.ok) console.error('dwDoReceive RPC error:', rpcRes.error);
      const m = masterDB.find(x=>x.code===item.item_code);
      if (m) m.stock = (m.stock||0) + recvQty;

    } else if (item.pg === 'teahouse') {
      const eqItem = masterDB.find(x=>x.pg==='equip_th' && x.name===masterDB.find(m=>m.code===item.item_code)?.name);
      if (eqItem) {
        const newEqStock = Math.max(0, eqItem.stock - recvQty);
        await sb.from('items').update({ stock: newEqStock, updated_at: new Date().toISOString() }).eq('code', eqItem.code);
        eqItem.stock = newEqStock;
      }
      const m = masterDB.find(x=>x.code===item.item_code);
      if (m) { const ns = m.stock + recvQty; await sb.from('items').update({ stock: ns, updated_at: new Date().toISOString() }).eq('code', item.item_code); m.stock = ns; }
    }
  } else {
    // NO_STOCK_CODES: บวก stock teahouse อย่างเดียว ไม่ตัดจากที่ไหน
    const m = masterDB.find(x=>x.code===item.item_code);
    if (m) { const ns = m.stock + recvQty; await sb.from('items').update({ stock: ns, updated_at: new Date().toISOString() }).eq('code', item.item_code); m.stock = ns; }
  }

  await sb.from('daily_withdrawals').update({
    status: 'received', received_qty: recvQty,
    factory_withdraw_status: 'received',
    factory_lot_id: lotId || null,
    factory_lot_sw: lotSw || null,
    received_at: new Date().toISOString()
  }).eq('id', id);
  item.status = 'received'; item.received_qty = recvQty;
  const scrollY = window.scrollY;
  await dbLoadDailyWithdrawals();
  renderDailyWithdrawPage();
  requestAnimationFrame(() => window.scrollTo(0, scrollY));
}

async function dwReceiveAllReady(pg) {
  const items = dwItems.filter(x=>x.pg===pg && x.status==='ready');
  if (!items.length) { showToast('ไม่มีรายการที่เตรียมแล้ว','err'); return; }
  if (!confirm(`ยืนยันรับเข้า ${items.length} รายการ?`)) return;
  for (const item of items) {
    const recvQty = item._recvQty !== undefined ? item._recvQty
      : (item.prepared_qty !== null && item.prepared_qty !== undefined ? item.prepared_qty
      : (item.suggested_qty||0));
    await dwDoReceive(item.id, item, recvQty, item._lotId||null, item._lotSw||null);
  }
}

async function dwReceiveAll() {
  const items = dwItems.filter(x=>x.status!=='received');
  for (const item of items) { if (!item._recvQty) item._recvQty = item.suggested_qty||0; await dwReceive(item.id); }
}

async function dwReceiveAllSection(pg) {
  const items = dwItems.filter(x=>x.pg===pg && x.status!=='received');
  if (!items.length) { showToast('ไม่มีรายการที่รอรับ','err'); return; }
  if (!confirm(`ยืนยันรับเข้า ${items.length} รายการ?`)) return;
  for (const item of items) { if (!item._recvQty) item._recvQty = item.suggested_qty||0; await dwReceive(item.id); }
}

async function dwConfirmAllSection(pg) { await dwReceiveAllSection(pg); }
function dwSetRecvQty(id, val) { const item=dwItems.find(x=>x.id===id); if(item) item._recvQty=parseFloat(val)||0; }

function dwFilterCat(btn, pg, cat) {
  document.querySelectorAll(`.dw-cat-${pg}`).forEach(b=>{ b.style.background='transparent'; b.style.color='var(--ink3)'; });
  btn.style.background='var(--ink)'; btn.style.color='var(--surface)';
  document.querySelectorAll(`.dw-row-${pg}`).forEach(row=>{
    row.style.display=(cat==='ทั้งหมด'||row.dataset.cat===cat)?'flex':'none';
  });
}

const DW_FINISH_NOTES = ['รอ lot ผลิตใหม่','รอคิวงานบรรจุ','รอเตรียมช่วงบ่าย','รอเตรียมใหม่ในวันพรุ่งนี้','เทสไม่ผ่าน'];

async function renderDailyWithdrawPage() {
  const div = document.getElementById('page-daily-withdraw');
  if (!div) return;
  div.innerHTML = `<div style="padding:24px;text-align:center;color:var(--ink4)"><i class="ti ti-loader" style="font-size:24px"></i></div>`;
  await dbGenerateDailyList();
  await dbLoadDailyWithdrawals();

  const finishCodes = dwItems.filter(x=>x.pg==='finish'&&x.status!=='received').map(x=>x.item_code);
  if (finishCodes.length) await dwLoadFactoryLots(finishCodes);

  const today    = new Date();
  const dateStr  = today.toLocaleDateString('th-TH',{weekday:'long',day:'2-digit',month:'long',year:'numeric'});
  const todayStr = today.toISOString().split('T')[0];

  if (!window._dwMainTab) window._dwMainTab = 'pending';

  const cntPending  = dwItems.filter(x=>x.status==='pending'||x.status==='preparing').length;
  const cntReady    = dwItems.filter(x=>x.status==='ready').length;
  const cntReceived = dwItems.filter(x=>x.status==='received').length;

  div.innerHTML = `
    <div class="page-header">
      <div><div class="page-title">เบิกประจำวัน</div>
        <div class="page-sub">${dateStr}</div></div>
      <div style="display:flex;gap:6px">
        <button class="btn btn-sm" onclick="dwManualReset()" style="font-size:11px">รีเซ็ต</button>
        <button class="btn btn-sm" onclick="renderDwHistoryPage()" style="font-size:11px">
          <i class="ti ti-history"></i> ประวัติ
        </button>
        <button class="btn btn-sm" onclick="(async()=>{await dbGenerateDailyList();await dbLoadDailyWithdrawals();dwRenderContent()})()" style="font-size:11px">
          <i class="ti ti-refresh"></i>
        </button>
      </div>
    </div>

    <div style="display:flex;gap:8px;margin-bottom:16px">
      ${[
        {key:'pending', label:'รอเตรียม',   cnt:cntPending},
        {key:'ready',   label:'เตรียมแล้ว', cnt:cntReady},
        {key:'received',label:'รับแล้ว',    cnt:cntReceived},
      ].map(t=>`<div onclick="window._dwMainTab='${t.key}';dwRenderContent()"
        style="flex:1;padding:10px 12px;text-align:center;border-radius:10px;cursor:pointer;
        border:${window._dwMainTab===t.key?'1.5px solid var(--ink)':'0.5px solid var(--line)'};
        background:${window._dwMainTab===t.key?'var(--ink)':'var(--surface)'};
        color:${window._dwMainTab===t.key?'var(--surface)':'var(--ink4)'}">
        <div style="font-size:18px;font-weight:500">${t.cnt}</div>
        <div style="font-size:10px;margin-top:2px">${t.label}</div>
      </div>`).join('')}
    </div>
    <div id="dw-content"></div>`;

  dwRenderContent();
}

function dwRenderContent() {
  const mainTab = window._dwMainTab || 'pending';
  const statuses = mainTab==='pending' ? ['pending','preparing'] : mainTab==='ready' ? ['ready'] : ['received'];
  const todayStr = new Date().toISOString().split('T')[0];

  // อัปเดต tab buttons
  const tabBtns = document.querySelectorAll('#page-daily-withdraw [onclick*="_dwMainTab"]');
  tabBtns.forEach(btn => {
    const key = btn.getAttribute('onclick').match(/'(\w+)'/)?.[1];
    const isActive = key === mainTab;
    btn.style.background = isActive ? 'var(--ink)' : 'var(--surface)';
    btn.style.color = isActive ? 'var(--surface)' : 'var(--ink4)';
    btn.style.border = isActive ? '1.5px solid var(--ink)' : '0.5px solid var(--line)';
  });

  const content = document.getElementById('dw-content');
  if (!content) return;

  function colHeader(mode) {
    if (mode==='pending') return `<div style="display:grid;grid-template-columns:1fr 56px 56px 36px;padding:4px 14px;font-size:9px;color:var(--ink4);background:var(--s2)">
      <span>รายการ</span><span style="text-align:right">แจ้งเบิก</span><span style="text-align:center">เตรียมเบิก</span><span></span>
    </div>`;
    if (mode==='ready') return `<div style="display:grid;grid-template-columns:1fr 48px 48px 56px 36px;padding:4px 14px;font-size:9px;color:var(--ink4);background:var(--s2)">
      <span>รายการ</span><span style="text-align:right">แจ้งเบิก</span><span style="text-align:right">เตรียม</span><span style="text-align:center">รับจริง</span><span></span>
    </div>`;
    return `<div style="display:grid;grid-template-columns:1fr 48px 48px 56px 36px;padding:4px 14px;font-size:9px;color:var(--ink4);background:var(--s2)">
      <span>รายการ</span><span style="text-align:right">แจ้งเบิก</span><span style="text-align:right">เตรียม</span><span style="text-align:right">รับแล้ว</span><span></span>
    </div>`;
  }

  function buildRow(item, mode) {
    const m = masterDB.find(x=>x.code===item.item_code);
    const isCarried = item.date && item.date !== todayStr;
    const prepQty = (item.prepared_qty!==null&&item.prepared_qty!==undefined&&item.prepared_qty>=0)
      ? item.prepared_qty : (item.suggested_qty||0);

    if (mode==='pending') {
      const isFinish = item.pg==='finish';
      // แสดง lot dropdown เฉพาะ item ที่มี lot (ตรวจ lotSubcats ด้วย)
      const lots = (isFinish && m && itemHasLot(m)) ? (dwFactoryLots[item.item_code]||[]) : [];
      const lotSel = (isFinish && m && itemHasLot(m) && lots.length)
        ? `<select onchange="dwSetLot(${item.id},this.value,this.options[this.selectedIndex].dataset.sw)"
            style="width:100%;margin-top:3px;padding:3px 6px;border:0.5px solid var(--line);border-radius:5px;font-size:10px;font-family:inherit;background:var(--surface);color:var(--ink)">
            <option value="">— Lot —</option>
            ${lots.map(l=>`<option value="${l.id}" data-sw="${l.lot_sw}" ${item._lotId===l.id?'selected':''}>${l.lot_sw} (${l.stock})</option>`).join('')}
          </select>` : '';

      const noteOpts = [...DW_FINISH_NOTES];
      if (item.preparer_note && !noteOpts.includes(item.preparer_note)) noteOpts.push(item.preparer_note);
      const noteInput = isFinish
        ? `<div style="margin-top:3px">
            <select id="note-sel-${item.id}"
              style="width:100%;padding:3px 6px;border:0.5px solid ${item.preparer_note?'#5b8fe8':'var(--line)'};border-radius:5px;font-size:10px;font-family:inherit;background:${item.preparer_note?'#eef3fc':'var(--surface)'};color:${item.preparer_note?'#2a5298':'var(--ink4)'}"
              onchange="dwApplyNoteDropdown(${item.id},this.value);if(this.value&&this.value!=='__custom__'){this.style.borderColor='#5b8fe8';this.style.background='#eef3fc';this.style.color='#2a5298'}else if(!this.value){this.style.borderColor='var(--line)';this.style.background='var(--surface)';this.style.color='var(--ink4)'}">
              <option value="">— หมายเหตุ —</option>
              ${noteOpts.map(n=>`<option value="${n}" ${item.preparer_note===n?'selected':''}>${n}</option>`).join('')}
              <option value="__custom__">+ เพิ่มหมายเหตุใหม่...</option>
            </select>
          </div>`
        : `<input type="text" placeholder="หมายเหตุ..." value="${item.preparer_note||''}"
            style="margin-top:3px;width:100%;padding:3px 6px;border:0.5px solid var(--line);border-radius:5px;font-size:10px;font-family:inherit;background:var(--surface);color:var(--ink4);outline:none"
            onchange="dwSetPreparerNote(${item.id},this.value)">`;

      return `<div style="display:grid;grid-template-columns:1fr 56px 56px 36px ${item.pg==='teahouse'?'28px':''};border-bottom:0.5px solid var(--line);align-items:start" id="dwrow-${item.id}">
        <div style="padding:9px 14px">
          <div style="font-size:12px;font-weight:500">${item.item_name}${isCarried?` <span style="font-size:9px;color:var(--ink4)">ค้างมา</span>`:''}</div>
          <div style="font-size:10px;color:var(--ink4);margin-top:1px">${m?.subcat||''}</div>
          ${item.note?`<div style="font-size:10px;color:var(--ink4);margin-top:2px;padding:2px 6px;background:var(--s2);border-radius:4px;border-left:2px solid var(--line)">${item.note}</div>`:''}
          ${lotSel}
          ${noteInput}
        </div>
        <div style="text-align:right;padding:9px 10px 0">
          <input type="number" min="0" value="${item.suggested_qty||0}"
            style="width:48px;padding:3px 5px;border:0.5px solid var(--line);border-radius:6px;font-size:12px;text-align:right;background:var(--surface);outline:none;font-family:inherit"
            onchange="dwUpdateSuggestedQty(${item.id},this.value)" onfocus="this.select()">
        </div>
        <div style="padding:9px 6px 0;text-align:center">
          <input type="number" min="0"
            value="${(item.prepared_qty!==null&&item.prepared_qty!==undefined&&item.prepared_qty>=0)?item.prepared_qty:''}"
            placeholder="${item.suggested_qty||0}"
            style="width:48px;padding:3px 5px;border:0.5px solid var(--line);border-radius:6px;font-size:12px;text-align:center;background:var(--surface);outline:none;font-family:inherit"
            oninput="dwSetPrepQty(${item.id},this.value)" onfocus="this.select()">
        </div>
        <div style="padding:9px 6px 0">
          <button onclick="dwSavePreparedNoReload(${item.id})"
            style="padding:4px 7px;border-radius:6px;border:none;background:var(--ink);color:var(--surface);font-size:11px;cursor:pointer">
            <i class="ti ti-check"></i>
          </button>
        </div>
        ${item.pg==='teahouse'?`<div style="padding:9px 4px 0">
          <button onclick="dwDeleteItem(${item.id})"
            style="padding:4px 6px;border-radius:6px;border:0.5px solid #e8a0a0;background:none;color:#b03030;font-size:11px;cursor:pointer">
            <i class="ti ti-trash"></i>
          </button>
        </div>`:''}
      </div>`;
    }

    if (mode==='ready') {
      return `<div style="display:grid;grid-template-columns:1fr 48px 48px 56px 36px;border-bottom:0.5px solid var(--line);align-items:start" id="dwrow-${item.id}">
        <div style="padding:9px 14px">
          <div style="font-size:12px;font-weight:500">${item.item_name}</div>
          <div style="font-size:10px;color:var(--ink4);margin-top:1px">${m?.subcat||''}</div>
          ${item.preparer_note?`<div style="font-size:10px;color:#2a5298;margin-top:2px;padding:2px 6px;background:#eef3fc;border-radius:4px;border:0.5px solid #5b8fe8">${item.preparer_note}</div>`:''}
        </div>
        <div style="text-align:right;padding:9px 10px 0;font-size:13px;color:var(--ink4)">${item.suggested_qty||0}</div>
        <div style="text-align:right;padding:9px 10px 0;font-size:13px">${prepQty}</div>
        <div style="padding:9px 4px 0;text-align:center">
          <input type="number" min="0" value="${prepQty}"
            style="width:52px;padding:3px 6px;border:0.5px solid var(--line);border-radius:6px;font-size:12px;text-align:center;background:var(--surface);outline:none;font-family:inherit"
            oninput="dwSetRecvQty(${item.id},this.value)" onfocus="this.select()"
            onkeydown="if(event.key==='Enter'){event.preventDefault();dwReceive(${item.id})}">
        </div>
        <div style="padding:9px 6px 0">
          <button onclick="dwReceive(${item.id})"
            style="padding:4px 7px;border-radius:6px;border:none;background:var(--ink);color:var(--surface);font-size:11px;cursor:pointer">
            <i class="ti ti-package-import"></i>
          </button>
        </div>
      </div>`;
    }

    return `<div style="display:grid;grid-template-columns:1fr 48px 48px 56px 36px;border-bottom:0.5px solid var(--line);align-items:center;opacity:.4">
      <div style="padding:8px 14px">
        <div style="font-size:12px;font-weight:500">${item.item_name}</div>
        <div style="font-size:10px;color:var(--ink4);margin-top:1px">${m?.subcat||''}</div>
      </div>
      <div style="text-align:right;padding:0 10px;font-size:12px;color:var(--ink4)">${item.suggested_qty||0}</div>
      <div style="text-align:right;padding:0 10px;font-size:12px">${prepQty}</div>
      <div style="text-align:right;padding:0 10px;font-size:12px">${item.received_qty||0}</div>
      <div style="padding:0 6px;text-align:center;color:var(--ink4)"><i class="ti ti-check"></i></div>
    </div>`;
  }

  function buildSection(pg, label) {
    const items = dwItems.filter(x=>x.pg===pg && statuses.includes(x.status));
    const mode  = mainTab;

    const copyBtn = `<button onclick="dwCopyForPrep('${pg}')"
        style="font-size:10px;padding:3px 9px;border-radius:6px;background:transparent;color:var(--ink4);border:0.5px solid var(--line);cursor:pointer;font-family:inherit">
        <i class="ti ti-copy"></i> คัดลอก
       </button>`;

    const actionBtn = mode==='pending'
      ? `<div style="display:flex;gap:5px">${copyBtn}<button onclick="dwSavePreparedAll('${pg}')"
          style="font-size:10px;padding:3px 9px;border-radius:6px;background:var(--ink);color:var(--surface);border:none;cursor:pointer;font-family:inherit">
          <i class="ti ti-checks"></i> บันทึกทั้งหมด (${items.length})
         </button></div>`
      : mode==='ready'
      ? `<div style="display:flex;gap:5px">${copyBtn}<button onclick="dwReceiveAllReady('${pg}')"
          style="font-size:10px;padding:3px 9px;border-radius:6px;background:var(--ink);color:var(--surface);border:none;cursor:pointer;font-family:inherit">
          <i class="ti ti-package-import"></i> รับเข้าทั้งหมด (${items.length})
         </button></div>`
      : copyBtn;

    const rows = items.length
      ? items.map(i=>buildRow(i,mode)).join('')
      : `<div style="padding:24px;text-align:center;font-size:11px;color:var(--ink4)">ไม่มีรายการค่ะ</div>`;

    return `<div style="border:0.5px solid var(--line);border-radius:10px;overflow:hidden;margin-bottom:12px">
      <div style="padding:8px 14px;background:var(--s2);border-bottom:0.5px solid var(--line);display:flex;align-items:center;justify-content:space-between">
        <span style="font-size:12px;font-weight:500">${label}
          <span style="font-size:10px;font-weight:400;color:var(--ink4);margin-left:4px">${items.length} รายการ</span>
        </span>
        ${actionBtn}
      </div>
      ${colHeader(mode)}
      ${rows}
    </div>`;
  }

  if (!window._dwPgTab) window._dwPgTab = 'finish';

  const cntFinish   = dwItems.filter(x=>x.pg==='finish'   && statuses.includes(x.status)).length;
  const cntTeahouse = dwItems.filter(x=>x.pg==='teahouse' && statuses.includes(x.status)).length;

  const pgTabs = [
    {key:'finish',   label:'สินค้าสำเร็จรูป', cnt:cntFinish},
    {key:'teahouse', label:'Stock Tea House',  cnt:cntTeahouse},
  ].map(t=>`<div onclick="window._dwPgTab='${t.key}';dwRenderContent()"
    style="flex:1;padding:8px 12px;text-align:center;border-radius:10px;cursor:pointer;
    border:${window._dwPgTab===t.key?'1.5px solid var(--ink)':'0.5px solid var(--line)'};
    background:${window._dwPgTab===t.key?'var(--ink)':'var(--surface)'};
    color:${window._dwPgTab===t.key?'var(--surface)':'var(--ink4)'}">
    <div style="font-size:16px;font-weight:500">${t.cnt}</div>
    <div style="font-size:10px;margin-top:1px">${t.label}</div>
  </div>`).join('');

  content.innerHTML = `<div style="display:flex;gap:8px;margin-bottom:12px">${pgTabs}</div>` +
    buildSection(window._dwPgTab, window._dwPgTab==='finish'?'สินค้าสำเร็จรูป':'Stock Tea House');
}

async function dwDeleteItem(id) {
  if (!confirm('ลบรายการนี้ออกจากเบิกประจำวัน?')) return;
  await sb.from('daily_withdrawals').delete().eq('id', id);
  dwItems = dwItems.filter(x=>x.id!==id);
  const row = document.getElementById('dwrow-'+id);
  if (row) { row.style.opacity='.3'; row.style.pointerEvents='none'; }
  dwRenderContent();
  showToast('ลบรายการแล้วค่ะ');
}

async function dwSavePreparedNoReload(id) {
  const item = dwItems.find(x=>x.id===id);
  if (!item) return;

  // อ่านค่าจาก DOM ก่อน (ก่อนที่จะ re-render)
  let prepQty = null;
  const prepInp = document.querySelector(`#dwrow-${id} input[oninput*="SetPrepQty"]`);
  if (prepInp && prepInp.value !== '') {
    prepQty = parseFloat(prepInp.value);
  } else if (item._prepQty !== undefined && item._prepQty !== null) {
    prepQty = item._prepQty;
  }
  if (prepQty === null || prepQty === undefined || isNaN(prepQty)) prepQty = item.suggested_qty||0;

  await sb.from('daily_withdrawals').update({
    status:'ready', prepared_qty:prepQty,
    prepared_at:new Date().toISOString(), updated_at:new Date().toISOString(),
    factory_lot_id: item._lotId || null,
    factory_lot_sw: item._lotSw || null,
  }).eq('id',id);
  item.status='ready'; item.prepared_qty=prepQty; item._prepQty=undefined;

  // อัปเดต UI เฉพาะ row ไม่ reload ทั้งหน้า
  const row = document.getElementById('dwrow-'+id);
  if (row) {
    row.style.opacity='.3';
    row.style.pointerEvents='none';
    row.innerHTML = `<div style="padding:8px 14px;grid-column:1/-1;font-size:11px;color:var(--ink4)">
      <i class="ti ti-check" style="color:#2d6a0f"></i> ${item.item_name} — บันทึกเตรียม ${prepQty} แล้วค่ะ
    </div>`;
  }

  // อัปเดตตัวเลข counter
  const cntPending = dwItems.filter(x=>x.status==='pending'||x.status==='preparing').length;
  const cntReady   = dwItems.filter(x=>x.status==='ready').length;
  const tabs = document.querySelectorAll('#page-daily-withdraw [onclick*="_dwMainTab"]');
  [cntPending, cntReady].forEach((cnt, i) => {
    if (tabs[i]) tabs[i].querySelector('div').textContent = cnt;
  });
  showToast('บันทึกเตรียมแล้วค่ะ');
}

function dwApplyNoteDropdown(id, val) {
  if (val === '__custom__') {
    const custom = prompt('กรอกหมายเหตุใหม่:');
    if (custom) {
      if (!DW_FINISH_NOTES.includes(custom)) DW_FINISH_NOTES.push(custom);
      dwSetPreparerNote(id, custom);
      dwRenderContent();
    }
    return;
  }
  dwSetPreparerNote(id, val);
}

async function dwSavePreparedAll(pg) {
  const items = dwItems.filter(x=>x.pg===pg && (x.status==='pending'||x.status==='preparing'));
  if (!items.length) { showToast('ไม่มีรายการที่รอเตรียม','err'); return; }
  if (!confirm(`ยืนยันบันทึกเตรียม ${items.length} รายการ?`)) return;
  // อ่านค่าจาก input fields ก่อนบันทึก
  items.forEach(item => {
    const inp = document.querySelector(`[oninput*="dwSetPrepQty(${item.id}"]`);
    if (inp && inp.value !== '') item._prepQty = parseFloat(inp.value);
    else if (item._prepQty === undefined) item._prepQty = item.suggested_qty||0;
  });
  for (const item of items) {
    await dwSavePrepared(item.id);
  }
}

async function dwSavePrepared(id) {
  const item = dwItems.find(x=>x.id===id);
  if (!item) return;

  // อ่านค่าจาก input DOM โดยตรง
  const inp = document.querySelector(`input[oninput*="dwSetPrepQty(${id},"]`);
  if (inp && inp.value !== '') item._prepQty = parseFloat(inp.value);

  const prepQty = (item._prepQty !== undefined && item._prepQty !== null)
    ? item._prepQty
    : (item.suggested_qty||0);

  await sb.from('daily_withdrawals').update({
    status: 'ready',
    prepared_qty: prepQty,
    prepared_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).eq('id', id);
  item.status = 'ready';
  item.prepared_qty = prepQty;
  item._prepQty = undefined;
  showToast('บันทึกจำนวนเตรียมแล้วค่ะ');

  // อัปเดตเฉพาะ row นั้น ไม่ re-render ทั้งหน้า
  const scrollY = window.scrollY;
  await dbLoadDailyWithdrawals();
  renderDailyWithdrawPage();
  requestAnimationFrame(() => window.scrollTo(0, scrollY));
}

async function dwUpdateSuggestedQty(id, val) {
  const qty = parseFloat(val)||0;
  await sb.from('daily_withdrawals').update({ suggested_qty: qty, updated_at: new Date().toISOString() }).eq('id', id);
  const item = dwItems.find(x=>x.id===id);
  if (item) item.suggested_qty = qty;
}

function dwSetPrepQty(id, val) {
  const item = dwItems.find(x=>x.id===id);
  if (item) item._prepQty = val===''?undefined:parseFloat(val);
}


function dwCopySectionText(pg) {
  const label = pg==='finish'?'สินค้าสำเร็จรูป':'Store 2';
  const items = dwItems.filter(x=>x.pg===pg && x.status!=='received');
  if (!items.length) { showToast(`ไม่มีรายการ${label}`,'err'); return; }
  const today = new Date().toLocaleDateString('th-TH',{day:'2-digit',month:'long',year:'numeric'});
  const lines = [`รายการเบิก${label} — ${today}`, ''];
  items.forEach((item,i)=>{
    const isCarried = item.date && item.date!==new Date().toISOString().split('T')[0];
    lines.push(`${i+1}. ${item.item_name}${isCarried?' [ค้างมา]':''} — เบิก ${item.suggested_qty||0}`);
    if (item.note) lines.push(`   หมายเหตุ: ${item.note}`);
  });
  navigator.clipboard.writeText(lines.join('\n')).then(()=>showToast(`คัดลอก${label} ${items.length} รายการแล้วค่ะ`));
}


function dwCopySection(pg) {
  const label = pg === 'finish' ? 'สินค้าสำเร็จรูป' : 'Store 2';
  const items = dwItems.filter(x => x.pg === pg && x.status !== 'received');
  if (!items.length) { showToast(`ไม่มีรายการ${label}`,'err'); return; }
  const today = new Date().toLocaleDateString('th-TH',{day:'2-digit',month:'long',year:'numeric'});
  const lines = [`รายการเบิก${label} ${today}`, ''];
  items.forEach((item, i) => {
    const qty = item.suggested_qty || 0;
    const dateTag = item.date !== new Date().toISOString().split('T')[0] ? ` [ค้างจาก ${new Date(item.date).toLocaleDateString('th-TH',{day:'2-digit',month:'short'})}]` : '';
    lines.push(`${i+1}. ${item.item_name}${dateTag} — เบิก ${qty}`);
  });
  navigator.clipboard.writeText(lines.join('\n')).then(()=>showToast(`คัดลอกรายการ${label} ${items.length} รายการแล้วค่ะ`));
}

/* ═══════════════════════════════════════════
   DAILY STOCKCOUNT MODULE — ตรวจนับเบิกประจำวัน
═══════════════════════════════════════════ */
let dscData    = {};
let dscCat     = '';
let dscS2Cat   = '';   // หมวดหมู่ย่อยของ store2
let dscSearch  = '';

async function renderDailyStockcountPage() {
  const div = document.getElementById('page-daily-stockcount');
  if (!div) return;
  dscRender(div);
}

function dscRender(divArg) {
  const div = divArg || document.getElementById('page-daily-stockcount');
  if (!div) return;

  const today    = new Date().toLocaleDateString('th-TH',{weekday:'long',day:'2-digit',month:'long',year:'numeric'});
  const finishItems = masterDB.filter(m => m.pg==='finish' && m.is_active!==false);
  const store2Items = masterDB.filter(m => m.pg==='teahouse' && m.is_active!==false);
  const allItems    = [...finishItems, ...store2Items];
  const allCounted  = Object.keys(dscData).filter(k=>dscData[k]?.actual!=='').length;

  // finish subcats
  const subcats = [...new Set(finishItems.map(m=>m.subcat||'ไม่มีหมวดหมู่'))].sort();
  if (!dscCat || !subcats.includes(dscCat)) dscCat = subcats[0]||'';

  // store2 subcats
  const s2Subcats = [...new Set(store2Items.map(m=>m.subcat||'ไม่มีหมวดหมู่'))].filter(Boolean).sort();
  if (!dscS2Cat || !s2Subcats.includes(dscS2Cat)) dscS2Cat = s2Subcats[0]||'';

  div.innerHTML = `
    <div class="page-header">
      <div><div class="page-title">ตรวจนับเบิกประจำวัน</div>
        <div class="page-sub">${today}</div></div>
      <div style="display:flex;gap:6px">
        <button class="btn btn-sm" onclick="dscCopy()" style="font-size:11px">
          <i class="ti ti-copy"></i> คัดลอก
        </button>
        <button class="btn btn-sm" onclick="dscData={};dscUpdateContent()" style="font-size:11px">
          <i class="ti ti-eraser"></i> ล้าง
        </button>
      </div>
    </div>

    <div style="display:flex;gap:8px;margin-bottom:14px">
      <div class="card" style="flex:1;padding:8px 12px;text-align:center">
        <div style="font-size:18px;font-weight:500" id="dsc-total">${allItems.length}</div>
        <div style="font-size:10px;color:var(--ink4);margin-top:1px">ทั้งหมด</div>
      </div>
      <div class="card" style="flex:1;padding:8px 12px;text-align:center">
        <div style="font-size:18px;font-weight:500;color:var(--acc)" id="dsc-counted">${allCounted}</div>
        <div style="font-size:10px;color:var(--ink4);margin-top:1px">นับแล้ว</div>
      </div>
      <div class="card" style="flex:1;padding:8px 12px;text-align:center">
        <div style="font-size:18px;font-weight:500" id="dsc-remain">${allItems.length-allCounted}</div>
        <div style="font-size:10px;color:var(--ink4);margin-top:1px">ยังไม่นับ</div>
      </div>
    </div>

    <div style="margin-bottom:12px">
      <input class="fi" placeholder="ค้นหาทุกคลัง..." value="${dscSearch}"
        oninput="dscSearch=this.value;dscUpdateContent()" style="max-width:260px;font-size:11px">
    </div>

    <div id="dsc-content"></div>`;

  dscUpdateContent();
}

function dscUpdateContent() {
  const content = document.getElementById('dsc-content');
  if (!content) return;

  const finishItems = masterDB.filter(m => m.pg==='finish' && m.is_active!==false);
  const store2Items = masterDB.filter(m => m.pg==='teahouse' && m.is_active!==false);
  const allItems    = [...finishItems, ...store2Items];

  const subcats   = [...new Set(finishItems.map(m=>m.subcat||'ไม่มีหมวดหมู่'))].sort();
  const s2Subcats = [...new Set(store2Items.map(m=>m.subcat||'ไม่มีหมวดหมู่'))].filter(Boolean).sort();

  if (!dscCat || !subcats.includes(dscCat))   dscCat   = subcats[0]||'';
  if (!dscS2Cat || !s2Subcats.includes(dscS2Cat)) dscS2Cat = s2Subcats[0]||'';

  // อัปเดต counters
  const allCounted = Object.keys(dscData).filter(k=>dscData[k]?.actual!=='').length;
  const totalEl = document.getElementById('dsc-total');
  const cntEl   = document.getElementById('dsc-counted');
  const remEl   = document.getElementById('dsc-remain');
  if (totalEl) totalEl.textContent = allItems.length;
  if (cntEl)   cntEl.textContent   = allCounted;
  if (remEl)   remEl.textContent   = allItems.length - allCounted;

  function buildRow(m, codeList) {
    const entry  = dscData[m.code];
    const hasVal = entry?.actual !== undefined && entry?.actual !== '';
    const actual = hasVal ? entry.actual : '';
    const note   = entry?.note || '';
    const isLow  = hasVal && parseFloat(actual) < (m.min||0);
    const spec   = m.spec || '';
    const rowBg  = !hasVal ? '' : isLow ? 'background:#fdf4f4' : 'background:#f4f9f0';
    const inpStyle = !hasVal ? 'border:0.5px solid var(--line);background:var(--surface)'
      : isLow ? 'border:0.5px solid #d04040;background:#fdf0f0'
      : 'border:0.5px solid #4a9a2a;background:#f0f7ec';
    const hint = hasVal ? (isLow ? 'ต่ำกว่า Min' : parseFloat(actual)>=(m.max||0)&&m.max>0 ? 'ครบ Max ✓' : '') : '';
    const hintColor = isLow ? '#b03030' : '#2d6a4f';
    return `<div style="display:grid;grid-template-columns:1fr 110px 28px;padding:12px 16px;border-bottom:0.5px solid var(--line);align-items:start;gap:12px;${rowBg}" id="dsc-row-${m.code}">
      <div>
        <div style="font-size:13px;font-weight:500;margin-bottom:2px">${m.name}</div>
        <div style="font-size:10px;color:var(--ink4)">
          ระบบ ${m.stock} · Min ${m.min||0} · Max ${m.max||0}
        </div>
        ${spec?`<div style="font-size:10px;color:var(--ink3);background:var(--s2);border-left:2px solid var(--line);padding:2px 8px;border-radius:0 4px 4px 0;margin-top:3px">${spec}</div>`:''}
        <input type="text" placeholder="หมายเหตุ..." value="${note}"
          style="margin-top:4px;width:100%;padding:3px 6px;border:0.5px solid var(--line);border-radius:5px;font-size:10px;font-family:inherit;background:var(--surface);color:var(--ink4);outline:none"
          onchange="dscSetNote('${m.code}',this.value)">
      </div>
      <div>
        <input type="number" min="0" step="0.01" inputmode="decimal" placeholder="กรอกจำนวน"
          value="${actual}" id="inp-${m.code}"
          style="padding:7px 10px;border-radius:8px;font-size:13px;text-align:right;width:100%;${inpStyle};outline:none;font-family:inherit"
          oninput="dscCalc('${m.code}',this.value)"
          onkeydown="dscNav(event,'${m.code}','${codeList}')"
          onfocus="this.select()">
        <div style="font-size:9px;text-align:right;min-height:12px;color:${hintColor};margin-top:2px">${hint}</div>
      </div>
      <button onclick="dscClearRow('${m.code}')"
        style="background:none;border:none;cursor:pointer;color:var(--ink4);font-size:14px;padding:0;margin-top:10px;opacity:${hasVal?1:.2}">✕</button>
    </div>`;
  }

  // ── FINISH section ──
  const finishCatTabs = subcats.map(sub => {
    const subItems  = finishItems.filter(m=>(m.subcat||'ไม่มีหมวดหมู่')===sub);
    const counted   = subItems.filter(m=>dscData[m.code]?.actual!==undefined && dscData[m.code]?.actual!=='').length;
    const isActive  = sub === dscCat;
    const allDone   = counted===subItems.length && subItems.length>0;
    return `<button onclick="dscCat='${sub.replace(/'/g,"\\'")}';dscUpdateContent()"
      style="padding:4px 12px;border-radius:20px;border:0.5px solid ${isActive?'var(--ink)':'var(--line)'};font-size:11px;cursor:pointer;font-family:inherit;background:${isActive?'var(--ink)':'transparent'};color:${isActive?'var(--surface)':'var(--ink4)'};display:inline-flex;align-items:center;gap:4px">
      ${sub}
      ${allDone?`<span style="font-size:9px;color:#2d6a0f;background:#edf5ec;padding:1px 5px;border-radius:8px">✓</span>`:counted?`<span style="font-size:9px;color:var(--ink4)">${counted}</span>`:''}
    </button>`;
  }).join('');

  const finishCatItems = finishItems.filter(m => {
    if ((m.subcat||'ไม่มีหมวดหมู่') !== dscCat) return false;
    if (dscSearch && !m.name.toLowerCase().includes(dscSearch.toLowerCase())) return false;
    return true;
  });
  const finishCodeList  = finishCatItems.map(m=>m.code).join(',');
  const finishRows      = finishCatItems.map(m=>buildRow(m,finishCodeList)).join('') ||
    `<div style="padding:24px;text-align:center;font-size:11px;color:var(--ink4)">ไม่พบรายการ</div>`;
  const finishCatCount  = finishCatItems.filter(m=>dscData[m.code]?.actual!==undefined && dscData[m.code]?.actual!=='').length;

  // ── STORE2 section ──
  const s2CatTabs = s2Subcats.map(sub => {
    const subItems  = store2Items.filter(m=>(m.subcat||'ไม่มีหมวดหมู่')===sub);
    const counted   = subItems.filter(m=>dscData[m.code]?.actual!==undefined && dscData[m.code]?.actual!=='').length;
    const isActive  = sub === dscS2Cat;
    const allDone   = counted===subItems.length && subItems.length>0;
    return `<button onclick="dscS2Cat='${sub.replace(/'/g,"\\'")}';dscUpdateContent()"
      style="padding:4px 12px;border-radius:20px;border:0.5px solid ${isActive?'var(--ink)':'var(--line)'};font-size:11px;cursor:pointer;font-family:inherit;background:${isActive?'var(--ink)':'transparent'};color:${isActive?'var(--surface)':'var(--ink4)'};display:inline-flex;align-items:center;gap:4px">
      ${sub}
      ${allDone?`<span style="font-size:9px;color:#2d6a0f;background:#edf5ec;padding:1px 5px;border-radius:8px">✓</span>`:counted?`<span style="font-size:9px;color:var(--ink4)">${counted}</span>`:''}
    </button>`;
  }).join('');

  const s2CatItems = store2Items.filter(m => {
    if ((m.subcat||'ไม่มีหมวดหมู่') !== dscS2Cat) return false;
    if (dscSearch && !m.name.toLowerCase().includes(dscSearch.toLowerCase())) return false;
    return true;
  });
  const s2CodeList  = s2CatItems.map(m=>m.code).join(',');
  const s2Rows      = s2CatItems.map(m=>buildRow(m,s2CodeList)).join('') ||
    `<div style="padding:24px;text-align:center;font-size:11px;color:var(--ink4)">ไม่พบรายการ</div>`;
  const s2CatCount  = s2CatItems.filter(m=>dscData[m.code]?.actual!==undefined && dscData[m.code]?.actual!=='').length;
  const s2Counted   = store2Items.filter(m=>dscData[m.code]?.actual!==undefined && dscData[m.code]?.actual!=='').length;

  content.innerHTML = `
    <!-- สินค้าสำเร็จรูป -->
    <div style="font-size:11px;font-weight:600;color:var(--ink4);text-transform:uppercase;letter-spacing:.3px;margin-bottom:8px">
      <i class="ti ti-package" style="font-size:12px"></i> สินค้าสำเร็จรูป
    </div>
    <div style="border:0.5px solid var(--line);border-radius:12px;overflow:hidden;margin-bottom:20px">
      <div style="padding:8px 16px;background:var(--s2);border-bottom:0.5px solid var(--line);display:flex;justify-content:space-between;align-items:center">
        <span style="font-size:12px;font-weight:500">${dscCat} · ${finishCatCount}/${finishCatItems.length}</span>
        <button class="btn btn-sm" onclick="dscSaveCat('${dscCat.replace(/'/g,"\\'")}',false)" style="font-size:10px">
          <i class="ti ti-check"></i> บันทึกหมวดนี้
        </button>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;padding:8px 14px;border-bottom:0.5px solid var(--line);background:var(--s2)">${finishCatTabs}</div>
      <div style="display:grid;grid-template-columns:1fr 110px 28px;padding:5px 16px;font-size:10px;color:var(--ink4);border-bottom:0.5px solid var(--line);background:var(--s2)">
        <span>รายการ</span><span style="text-align:right">นับจริง</span><span></span>
      </div>
      ${finishRows}
    </div>

    <!-- Stock Tea House -->
    <div style="font-size:11px;font-weight:600;color:var(--ink4);text-transform:uppercase;letter-spacing:.3px;margin-bottom:8px">
      <i class="ti ti-building-store" style="font-size:12px"></i> Stock Tea House
    </div>
    <div style="border:0.5px solid var(--line);border-radius:12px;overflow:hidden;margin-bottom:16px">
      <div style="padding:8px 16px;background:var(--s2);border-bottom:0.5px solid var(--line);display:flex;justify-content:space-between;align-items:center">
        <span style="font-size:12px;font-weight:500">${dscS2Cat} · ${s2CatCount}/${s2CatItems.length} <span style="color:var(--ink4);font-weight:400;font-size:10px">(รวม ${s2Counted}/${store2Items.length})</span></span>
        <button class="btn btn-sm" onclick="dscSaveCat('equip_th',true)" style="font-size:10px">
          <i class="ti ti-check"></i> บันทึกหมวดนี้
        </button>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;padding:8px 14px;border-bottom:0.5px solid var(--line);background:var(--s2)">${s2CatTabs}</div>
      <div style="display:grid;grid-template-columns:1fr 110px 28px;padding:5px 16px;font-size:10px;color:var(--ink4);border-bottom:0.5px solid var(--line);background:var(--s2)">
        <span>รายการ</span><span style="text-align:right">นับจริง</span><span></span>
      </div>
      ${s2Rows}
    </div>

    <div style="padding:10px 16px;background:var(--s2);border:0.5px solid var(--line);border-radius:12px;display:flex;justify-content:flex-end;gap:6px">
      <button class="btn btn-sm" onclick="dscSaveAll()" style="font-size:11px">
        <i class="ti ti-checks"></i> บันทึกทั้งหมด (${allCounted})
      </button>
    </div>`;
}

function dscCalc(code, val) {
  if (!dscData[code]) dscData[code] = {};
  dscData[code].actual = val === '' ? '' : parseFloat(val)||0;
  const m = masterDB.find(x=>x.code===code);
  const inp = document.getElementById('inp-'+code);
  const hint = inp?.nextElementSibling;
  const a = parseFloat(val);
  if (inp && !isNaN(a) && m) {
    const isLow = a < (m.min||0);
    inp.style.borderColor = isLow ? '#d04040' : '#4a9a2a';
    inp.style.background  = isLow ? '#fdf0f0' : '#f0f7ec';
    if (hint) { hint.textContent = isLow ? 'ต่ำกว่า Min' : a>=(m.max||0)&&m.max>0?'ครบ Max ✓':''; hint.style.color = isLow?'#b03030':'#2d6a4f'; }
  } else if (inp) {
    inp.style.borderColor='var(--line)'; inp.style.background='var(--surface)';
    if (hint) hint.textContent='';
  }
  // อัปเดต counter
  const allItems   = masterDB.filter(m=>['finish','teahouse'].includes(m.pg)&&m.is_active!==false);
  const allCounted = Object.keys(dscData).filter(k=>dscData[k]?.actual!=='').length;
  const cntEl = document.getElementById('dsc-counted');
  const remEl = document.getElementById('dsc-remain');
  if (cntEl) cntEl.textContent = allCounted;
  if (remEl) remEl.textContent = allItems.length - allCounted;
}

function dscNav(event, code, codesStr) {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  const codes = codesStr.split(',');
  const idx   = codes.indexOf(code);
  const next  = codes[idx+1];
  if (next) { const el = document.getElementById('inp-'+next); if(el){el.focus();el.select();} }
}

function dscSetNote(code, val) {
  if (!dscData[code]) dscData[code] = {};
  dscData[code].note = val;
}

function dscClearRow(code) {
  delete dscData[code];
  const inp = document.getElementById('inp-'+code);
  if (inp) { inp.value=''; inp.style.border='0.5px solid var(--line)'; inp.style.background='var(--surface)'; }
  const hint = inp?.nextElementSibling;
  if (hint) hint.textContent='';
  dscCalc(code,'');
}

async function dscSaveCat(cat, isStore2) {
  const items = isStore2
    ? masterDB.filter(m=>m.pg==='teahouse'&&m.is_active!==false&&(m.subcat||'ไม่มีหมวดหมู่')===dscS2Cat)
    : masterDB.filter(m=>m.pg==='finish'&&m.is_active!==false&&(m.subcat||'ไม่มีหมวดหมู่')===cat);
  const rows = items.filter(m=>dscData[m.code]!==undefined && dscData[m.code]?.actual!==undefined && dscData[m.code]?.actual!==undefined && dscData[m.code]?.actual!=='');
  if (!rows.length) { showToast('ยังไม่ได้กรอกจำนวนค่ะ','err'); return; }
  for (const m of rows) {
    const actual = parseFloat(dscData[m.code].actual)||0;
    await sb.from('items').update({ stock: actual, updated_at: new Date().toISOString() }).eq('code', m.code);
    const mi = masterDB.find(x=>x.code===m.code); if(mi) mi.stock = actual;
  }
  await dbGenerateDailyList();
  await dbLoadDailyWithdrawals();
  if (typeof dwRenderContent === 'function') dwRenderContent();
  showToast(`บันทึก ${rows.length} รายการ — อัปเดตเบิกประจำวันแล้วค่ะ`);
}

async function dscSaveAll() {
  const allItems = masterDB.filter(m=>['finish','teahouse'].includes(m.pg)&&m.is_active!==false);
  const rows = allItems.filter(m=>dscData[m.code]!==undefined && dscData[m.code]?.actual!==undefined && dscData[m.code]?.actual!==undefined && dscData[m.code]?.actual!=='');
  if (!rows.length) { showToast('ยังไม่ได้กรอกจำนวนค่ะ','err'); return; }
  for (const m of rows) {
    const actual = parseFloat(dscData[m.code].actual)||0;
    await sb.from('items').update({ stock: actual, updated_at: new Date().toISOString() }).eq('code', m.code);
    const mi = masterDB.find(x=>x.code===m.code); if(mi) mi.stock = actual;
  }
  await dbGenerateDailyList();
  await dbLoadDailyWithdrawals();
  if (typeof dwRenderContent === 'function') dwRenderContent();
  showToast(`บันทึกทั้งหมด ${rows.length} รายการ — อัปเดตเบิกประจำวันแล้วค่ะ`);
}


async function renderDwHistoryPage() {
  const div = document.getElementById('page-daily-withdraw');
  if (!div) return;
  div.innerHTML = `<div style="padding:24px;text-align:center;color:var(--ink4)"><i class="ti ti-loader" style="font-size:24px"></i></div>`;

  if (!window._dwHistDate) window._dwHistDate = new Date().toISOString().split('T')[0];

  const dateFrom = window._dwHistDate;
  const dateTo   = window._dwHistDate;

  const { data } = await sb.from('daily_withdrawals')
    .select('*')
    .eq('status','received')
    .gte('received_at', dateFrom + 'T00:00:00')
    .lte('received_at', dateTo + 'T23:59:59')
    .order('received_at', { ascending: false });

  const rows = data || [];

  const byPg = {
    finish: rows.filter(r=>r.pg==='finish'),
    store2: rows.filter(r=>r.pg==='teahouse'),
  };

  function buildTable(items, label) {
    if (!items.length) return '';
    const trows = items.map(r => {
      const prepQty = (r.prepared_qty!==null&&r.prepared_qty!==undefined) ? r.prepared_qty : (r.suggested_qty||0);
      const recvTime = r.received_at
        ? new Date(r.received_at).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'})
        : '—';
      const noteHtml = r.preparer_note
        ? `<span style="font-size:10px;color:#2a5298;padding:1px 6px;background:#eef3fc;border-radius:4px;border:0.5px solid #5b8fe8">${r.preparer_note}</span>`
        : '<span style="color:var(--ink4)">—</span>';
      return `<tr style="border-bottom:0.5px solid var(--line)">
        <td style="padding:8px 14px;font-size:12px;font-weight:500">${r.item_name}</td>
        <td style="padding:8px 12px;text-align:right;font-size:12px;color:var(--ink4)">${r.suggested_qty||0}</td>
        <td style="padding:8px 12px;text-align:right;font-size:12px">${prepQty}</td>
        <td style="padding:8px 12px;text-align:right;font-size:13px;font-weight:500">${r.received_qty||0}</td>
        <td style="padding:8px 12px;font-size:10px;color:var(--ink4)">${recvTime}</td>
        <td style="padding:8px 12px">${noteHtml}</td>
      </tr>`;
    }).join('');

    return `<div style="margin-bottom:14px">
      <div style="font-size:11px;font-weight:600;color:var(--ink4);text-transform:uppercase;letter-spacing:.3px;margin-bottom:6px">${label} · ${items.length} รายการ</div>
      <div style="border:0.5px solid var(--line);border-radius:10px;overflow:hidden">
        <table style="width:100%;border-collapse:collapse">
          <thead>
            <tr style="background:var(--s2);border-bottom:0.5px solid var(--line)">
              <th style="padding:5px 14px;font-size:10px;font-weight:500;color:var(--ink4);text-align:left">รายการ</th>
              <th style="padding:5px 12px;font-size:10px;font-weight:500;color:var(--ink4);text-align:right">แจ้งเบิก</th>
              <th style="padding:5px 12px;font-size:10px;font-weight:500;color:var(--ink4);text-align:right">เตรียม</th>
              <th style="padding:5px 12px;font-size:10px;font-weight:500;color:var(--ink4);text-align:right">รับจริง</th>
              <th style="padding:5px 12px;font-size:10px;font-weight:500;color:var(--ink4)">เวลา</th>
              <th style="padding:5px 12px;font-size:10px;font-weight:500;color:var(--ink4)">หมายเหตุ</th>
            </tr>
          </thead>
          <tbody>${trows}</tbody>
        </table>
      </div>
    </div>`;
  }

  const dateDisplay = new Date(dateFrom+'T12:00:00').toLocaleDateString('th-TH',{weekday:'long',day:'2-digit',month:'long',year:'numeric'});

  div.innerHTML = `
    <div class="page-header">
      <div><div class="page-title">ประวัติรับเข้า</div>
        <div class="page-sub">${dateDisplay}</div></div>
      <div style="display:flex;gap:6px;align-items:center">
        <input type="date" value="${dateFrom}"
          style="padding:5px 8px;border:0.5px solid var(--line);border-radius:8px;font-size:12px;font-family:inherit;background:var(--surface);color:var(--ink);outline:none"
          onchange="window._dwHistDate=this.value;renderDwHistoryPage()">
        <button class="btn btn-sm" onclick="renderDailyWithdrawPage()">
          <i class="ti ti-arrow-left"></i> กลับ
        </button>
      </div>
    </div>

    ${rows.length === 0
      ? `<div style="padding:48px;text-align:center;color:var(--ink4)">
          <i class="ti ti-history" style="font-size:32px;display:block;margin-bottom:8px;opacity:.3"></i>
          ไม่มีประวัติในวันนี้ค่ะ
        </div>`
      : `<div style="display:flex;gap:8px;margin-bottom:14px">
          <div class="card" style="flex:1;padding:8px 12px;text-align:center">
            <div style="font-size:20px;font-weight:500">${rows.length}</div>
            <div style="font-size:10px;color:var(--ink4);margin-top:2px">รายการทั้งหมด</div>
          </div>
          <div class="card" style="flex:1;padding:8px 12px;text-align:center">
            <div style="font-size:20px;font-weight:500">${byPg.finish.length}</div>
            <div style="font-size:10px;color:var(--ink4);margin-top:2px">สินค้าสำเร็จรูป</div>
          </div>
          <div class="card" style="flex:1;padding:8px 12px;text-align:center">
            <div style="font-size:20px;font-weight:500">${byPg.store2.length}</div>
            <div style="font-size:10px;color:var(--ink4);margin-top:2px">Stock Tea House</div>
          </div>
        </div>
        ${buildTable(byPg.finish, 'สินค้าสำเร็จรูป')}
        ${buildTable(byPg.store2, 'Stock Tea House')}`
    }`;
}

function dwCopyForPrep(pg) {
  const today = new Date().toLocaleDateString('th-TH',{day:'2-digit',month:'long',year:'numeric'});
  const pending = dwItems.filter(x=>x.status==='pending'||x.status==='preparing');

  const finish = pending.filter(x=>x.pg==='finish');
  const store2 = pending.filter(x=>x.pg==='teahouse');

  function getUnit(name) {
    if (/^LL\./i.test(name)) return 'กรัม';
    const n = name.toLowerCase();
    if (n.includes('กิโล') || n.includes(' kg')) return 'กิโลกรัม';
    if (n.includes(' g)') || n.includes(' g ') || n.endsWith(' g') || / \d+ g/.test(n)) return 'ถุง';
    if (n.includes('กล่อง')) return 'กล่อง';
    if (n.includes('ซอง')) return 'ซอง';
    if (n.includes('กระปุก')) return 'กระปุก';
    if (n.includes('ห่อ')) return 'ห่อ';
    if (n.includes('แพค') || n.includes('pack')) return 'แพค';
    if (n.includes('ขวด')) return 'ขวด';
    if (n.includes('แกลลอน')) return 'แกลลอน';
    const m = masterDB.find(x=>x.name===name);
    return m?.unit || '';
  }

  function buildBySubcat(items) {
    const lines = [];
    const groups = {};
    items.forEach(x => {
      const m = masterDB.find(i=>i.code===x.item_code);
      const sub = m?.subcat || 'อื่นๆ';
      if (!groups[sub]) groups[sub] = [];
      groups[sub].push(x);
    });
    Object.entries(groups).forEach(([sub, gItems]) => {
      lines.push(`\n${sub}`);
      gItems.forEach(x => lines.push(`* ${x.item_name} จำนวน ${x.suggested_qty||0} ${getUnit(x.item_name)}`));
    });
    return lines;
  }

  const lines = [`รายการเบิกประจำวัน — ${today}`];

  if (pg === 'finish' || !pg) {
    if (finish.length) {
      if (!pg) lines.push('\n═══ สินค้าสำเร็จรูป ═══');
      lines.push(...buildBySubcat(finish));
    }
  }
  if (pg === 'teahouse' || !pg) {
    if (store2.length) {
      if (!pg) lines.push('\n═══ Stock Tea House ═══');
      lines.push(...buildBySubcat(store2));
    }
  }

  navigator.clipboard.writeText(lines.join('\n')).then(()=>showToast('คัดลอกรายการเบิกแล้วค่ะ'));
}

async function dwManualReset() {
  const items = dwItems.filter(x=>x.status==='preparing'||x.status==='ready');
  if (!items.length) { showToast('ไม่มีรายการที่จะรีเซ็ต','err'); return; }
  if (!confirm(`รีเซ็ต ${items.length} รายการกลับเป็น "รอเตรียม" ใหม่?`)) return;
  await dwDailyReset();
}

async function dwDailyReset() {
  // reset รายการที่ยังไม่รับเข้า → pending (คง suggested_qty เดิม)
  const { data: items, error } = await sb.from('daily_withdrawals')
    .select('id')
    .in('status', ['preparing', 'ready']);
  if (error || !items?.length) return;

  await sb.from('daily_withdrawals').update({
    status: 'pending',
    prepared_qty: null,
    prepared_at: null,
    prepared_by: null,
    updated_at: new Date().toISOString(),
  }).in('id', items.map(x=>x.id));

  showToast('รีเซ็ตรายการเบิกประจำวันแล้วค่ะ (15.00 น.)');
  if (curPage === 'daily-withdraw') renderDailyWithdrawPage();
}


/* ═══════════════════════════════════════════
   PURCHASE ORDER MODULE — รายการจัดซื้อ
═══════════════════════════════════════════ */

const PO_EXCLUDE_SUBCATS = [
  'ภาชนะ','อื่นๆ','อุปกรณ์ชงเครื่องดื่ม','อุปกรณ์ตกแต่ง',
  'อุปกรณ์ทำขนม','อุปกรณ์สำนักงาน','อุปกรณ์ส่องสว่าง','เครื่องใช้ไฟฟ้า'
];

let poQtyEdits   = {};
let poDragSup    = null;
let poDragCode   = null;
let poCtxSupKey  = null;
let poCtxCode    = null;
let poGroups     = {};
let poManualItems = {};

function renderAlertGroupPage(group) {
  if (group === 'purchase') renderPurchaseOrderPage();
}

// ── Tea House Purchase Workflow (same as Factory) ──
let thPwOrders = [];
let _thPwSavedSuppliers = new Set();

const TH_PW_STATUS = {
  ordered:  { label: 'สั่งซื้อแล้ว',    color: '#5b8fe8', bg: '#eef3fc' },
  waiting:  { label: 'รอชำระ',          color: '#e28c3a', bg: '#fef6ec' },
  tracking: { label: 'กำลังจัดส่ง',     color: '#9b59b6', bg: '#f5eefb' },
  received: { label: 'รับเข้าคลังแล้ว', color: '#7f8c8d', bg: '#f4f6f7' },
};

async function renderPurchaseOrderPage() {
  const div = document.getElementById('page-alert-purchase');
  if (!div) return;
  div.innerHTML = `<div style="padding:24px;text-align:center;color:var(--ink4)"><i class="ti ti-loader" style="font-size:24px;animation:spin 1s linear infinite"></i></div>`;

  // โหลด purchase_orders
  const { data: poData } = await sb.from('purchase_orders')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: false });
  thPwOrders = poData || [];

  // โหลด purchase_suppliers แยก แล้ว join ใน JS
  if (paymentSuppliersDB.length === 0) await loadThPaymentSuppliers();
  thPwOrders.forEach(po => {
    po.purchase_suppliers = paymentSuppliersDB.find(s => s.id === po.supplier_id) || null;
  });

  // จัดกลุ่ม PO
  const groups = {};
  thPwOrders.forEach(po => {
    const key = po.po_group_id || `${po.supplier_id}_${po.created_at?.slice(0,10)}`;
    if (!groups[key]) groups[key] = { key, supplier: po.purchase_suppliers, items: [], status: po.pay_status||'ordered', created_at: po.created_at };
    groups[key].items.push(po);
  });
  const existingPOList = Object.values(groups).sort((a,b) => new Date(b.created_at) - new Date(a.created_at));

  // ดึง belowMin จาก equip_th (Stock Store 2) ที่ยังไม่มี PO
  const activePOSuppliers = new Set(
    existingPOList
      .filter(g => ['ordered','waiting','tracking'].includes(g.items[0]?.pay_status||'ordered'))
      .map(g => g.supplier?.name).filter(Boolean)
  );
  const belowMinBySup = {};
  masterDB.filter(m =>
    m.is_active !== false && m.min > 0 && m.stock <= m.min && m.supplier_name &&
    m.pg === 'equip_th' &&
    !activePOSuppliers.has(m.supplier_name) && !_thPwSavedSuppliers.has(m.supplier_name)
  ).forEach(m => {
    if (!belowMinBySup[m.supplier_name]) belowMinBySup[m.supplier_name] = [];
    belowMinBySup[m.supplier_name].push(m);
  });

  const statusCounts = {};
  Object.keys(TH_PW_STATUS).forEach(k => statusCounts[k] = existingPOList.filter(g=>(g.items[0]?.pay_status||'ordered')===k).length);
  const pendingCount = Object.keys(belowMinBySup).length;

  div.innerHTML = `
    <div class="page-header">
      <div><div class="page-title">รายการจัดซื้อ</div></div>
    </div>
    <div style="display:flex;gap:6px;margin-bottom:14px;overflow-x:auto;padding-bottom:2px">
      <button onclick="thPwFilterStep('pending')" id="th-pw-tab-pending"
        style="display:flex;align-items:center;gap:5px;padding:6px 14px;border-radius:20px;border:1px solid var(--line);font-size:11px;cursor:pointer;font-family:inherit;background:var(--surface);color:var(--ink3);white-space:nowrap;flex-shrink:0">
        <i class="ti ti-clock" style="font-size:12px"></i> รอยืนยัน
        ${pendingCount?`<span style="background:var(--acc);color:#fff;font-size:9px;padding:1px 5px;border-radius:8px">${pendingCount}</span>`:''}
      </button>
      ${Object.entries(TH_PW_STATUS).map(([k,v]) => `
        <button onclick="thPwFilterStep('${k}')" id="th-pw-tab-${k}"
          style="display:flex;align-items:center;gap:5px;padding:6px 14px;border-radius:20px;border:1px solid var(--line);font-size:11px;cursor:pointer;font-family:inherit;background:var(--surface);color:var(--ink3);white-space:nowrap;flex-shrink:0">
          ${v.label}
          ${statusCounts[k]?`<span style="background:var(--acc);color:#fff;font-size:9px;padding:1px 5px;border-radius:8px">${statusCounts[k]}</span>`:''}
        </button>`).join('')}
    </div>
    <div id="th-pw-cards" style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px"></div>`;

  window._thPwBelowMinBySup = belowMinBySup;
  window._thPwExistingPOList = existingPOList;
  thPwFilterStep('pending');
}

let _thPwCurrentStep = 'pending';
function thPwFilterStep(step) {
  _thPwCurrentStep = step;
  ['pending','ordered','waiting','tracking','received'].forEach(k => {
    const t = document.getElementById(`th-pw-tab-${k}`);
    if (!t) return;
    if (k === step) { t.style.background='var(--ink)'; t.style.color='var(--surface)'; t.style.borderColor='var(--ink)'; }
    else { t.style.background='var(--surface)'; t.style.color='var(--ink3)'; t.style.borderColor='var(--line)'; }
  });
  const cards = document.getElementById('th-pw-cards');
  if (!cards) return;
  if (step === 'pending') {
    const belowMinBySup = window._thPwBelowMinBySup || {};
    cards.innerHTML = Object.entries(belowMinBySup).map(([supName, items]) => thPwBuildNeedOrderCard(supName, items)).join('') ||
      `<div style="padding:40px;text-align:center;color:var(--ink4);grid-column:1/-1"><i class="ti ti-check" style="font-size:32px;display:block;margin-bottom:8px;opacity:.25;color:#2d9e6b"></i>ทุกรายการ stock ปกติค่ะ</div>`;
    return;
  }
  const list = (window._thPwExistingPOList||[]).filter(g => (g.items[0]?.pay_status||'ordered') === step);
  cards.innerHTML = list.length ? list.map(g => thPwBuildGroupCard(g)).join('') :
    `<div style="padding:40px;text-align:center;color:var(--ink4);grid-column:1/-1"><i class="ti ti-clipboard-off" style="font-size:32px;display:block;margin-bottom:8px;opacity:.25"></i>ไม่มีรายการค่ะ</div>`;
}

function thPwBuildNeedOrderCard(supName, items) {
  const ek = supName.replace(/'/g,"\\'");
  const cardId = 'th-pw-need-' + supName.replace(/[^a-zA-Z0-9]/g,'_');
  const sup = paymentSuppliersDB?.find(s=>s.name===supName) || {};
  const supId = sup?.id || '';

  const rows = items.map((m,i) => {
    const need = Math.max(0, (m.max||0) - m.stock);
    const sc = m.stock <= 0 ? 'var(--red)' : 'var(--acc)';
    const rowId = `${cardId}-row-${i}`;
    return `<div style="padding:6px 12px;border-bottom:0.5px solid var(--line)">
      <div class="ir-name">${m.name}</div>
      <div class="ir-meta" style="margin-bottom:4px">
        <span class="ir-stock"><strong style="color:${sc}">${m.stock}</strong></span>
        <span class="ir-minmax">Min ${m.min} · Max ${m.max}</span>
      </div>
      <div style="display:grid;grid-template-columns:1fr 70px 60px 28px;gap:4px;align-items:center">
        <input class="fi" id="${rowId}-name" value="${m.name}" style="font-size:11px">
        <input class="fi" type="number" id="${rowId}-qty" value="${need}" style="font-size:11px;text-align:right">
        <input class="fi" id="${rowId}-unit" value="${m.unit||''}" style="font-size:11px">
        <button style="background:none;border:none;cursor:pointer;color:#b03030;font-size:14px;padding:0" onclick="this.closest('[style*=padding]')?.remove()"><i class="ti ti-x"></i></button>
      </div>
      <input type="hidden" id="${rowId}-unit-val" value="${m.unit||''}">
    </div>`;
  }).join('');

  return `<div style="border:0.5px solid var(--line);border-radius:10px;overflow:hidden;background:var(--surface)" id="${cardId}">
    <div style="padding:7px 12px;border-bottom:0.5px solid var(--line);display:flex;align-items:center;justify-content:space-between">
      <div>
        <div class="ir-name">${supName}</div>
        ${sup.phone||sup.line_id?`<div style="font-size:10px;color:var(--ink4);margin-top:2px">${sup.phone?`📞 ${sup.phone} `:''} ${sup.line_id?`LINE: ${sup.line_id}`:''}</div>`:''}
      </div>
      <button class="btn btn-sm" onclick="thPwCopyNeedOrder('${ek}')" style="font-size:10px"><i class="ti ti-copy"></i></button>
    </div>
    <div style="display:grid;grid-template-columns:1fr 70px 60px 28px;gap:4px;padding:3px 12px;font-size:10px;color:var(--ink4);background:var(--s2)">
      <span>ชื่อรายการ</span><span style="text-align:right">จำนวน</span><span>หน่วย</span><span></span>
    </div>
    ${rows}
    <div style="padding:8px 12px;background:var(--s2);border-top:0.5px solid var(--line);display:flex;justify-content:flex-end">
      <button class="btn btn-sm btn-primary" onclick="thPwSaveFromCard('${ek}','${supId}','${cardId}')">
        <i class="ti ti-device-floppy"></i> บันทึกคำสั่งซื้อ
      </button>
    </div>
  </div>`;
}

function thPwCopyNeedOrder(supName) {
  const items = masterDB.filter(m=>m.is_active!==false&&m.min>0&&m.stock<=m.min&&m.supplier_name===supName);
  const today = new Date().toLocaleDateString('th-TH',{day:'2-digit',month:'long',year:'numeric'});
  const lines = [`ใบสั่งซื้อ — ${supName}`, `วันที่ ${today}`, '─'.repeat(30)];
  items.forEach((m,i) => {
    const need = Math.max(0,(m.max||0)-m.stock);
    lines.push(`${i+1}. ${m.name}  จำนวน ${need} ${m.unit||''}`);
  });
  navigator.clipboard.writeText(lines.join('\n')).then(()=>showToast('คัดลอกแล้วค่ะ'));
}

async function thPwSaveFromCard(supName, supId, cardId) {
  if (window._thPwSaving) return;
  window._thPwSaving = true;
  try { await _thPwSaveFromCardCore(supName, supId, cardId); }
  finally { window._thPwSaving = false; }
}

async function _thPwSaveFromCardCore(supName, supId, cardId) {
  if (!supId) { showToast('ไม่พบข้อมูลซัพพลายเออร์ค่ะ','err'); return; }
  const card = document.getElementById(cardId);
  if (!card) return;
  const nameInputs = card.querySelectorAll('[id$="-name"]');
  const items = [];
  nameInputs.forEach(inp => {
    const rowId = inp.id.replace('-name','');
    const name = inp.value.trim();
    const qty = parseFloat(document.getElementById(`${rowId}-qty`)?.value)||0;
    const unit = document.getElementById(`${rowId}-unit`)?.value||'';
    if (name && qty > 0) items.push({ item_name:name, qty, unit });
  });
  if (!items.length) { showToast('กรุณาระบุรายการและจำนวนค่ะ','err'); return; }
  const groupId = `grp_${Date.now()}`;
  await Promise.all(items.map(item =>
    sb.from('purchase_orders').insert({
      supplier_id: parseInt(supId), supplier_name: supName, po_group_id: groupId,
      item_name: item.item_name, qty: item.qty, unit: item.unit,
      pay_status: 'ordered', is_active: true,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString()
    })
  ));
  _thPwSavedSuppliers.add(supName);
  showToast(`บันทึกคำสั่งซื้อ ${supName} แล้วค่ะ`);
  await renderPurchaseOrderPage();
  thPwFilterStep('ordered');
}

function thPwBuildGroupCard(g) {
  const sup = g.supplier;
  const status = g.items[0]?.pay_status || 'ordered';
  const st = TH_PW_STATUS[status] || TH_PW_STATUS.ordered;
  const total = g.items.reduce((s,i)=>s+(i.total_price||0),0);
  const groupId = g.key;
  const date = new Date(g.created_at).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});
  const isWaiting = status === 'waiting';

  const itemRows = g.items.map(po => {
    if (isWaiting) return `<div style="display:grid;grid-template-columns:1fr 55px 90px 85px;gap:6px;padding:6px 0;border-bottom:0.5px solid var(--line);font-size:12px;align-items:center" id="th-pw-row-${po.id}">
      <div style="font-weight:500">${po.item_name}</div>
      <div style="text-align:right;color:var(--ink4);font-size:11px">${po.qty} ${po.unit||''}</div>
      <input class="fi" type="number" placeholder="ราคา/หน่วย" value="${po.price_per_unit||''}" style="font-size:11px;text-align:right" id="th-pw-price-${po.id}" oninput="thPwCalcTotal('${groupId}')">
      <div style="text-align:right;font-weight:500;font-size:11px" id="th-pw-total-${po.id}">${po.total_price?po.total_price.toLocaleString()+' ฿':'-'}</div>
    </div>`;
    return `<div style="display:grid;grid-template-columns:1fr 80px;gap:6px;padding:6px 0;border-bottom:0.5px solid var(--line);font-size:12px;align-items:center">
      <div style="font-weight:500">${po.item_name}</div>
      <div style="text-align:right;color:var(--ink4);font-size:11px">${po.qty} ${po.unit||''}</div>
    </div>`;
  }).join('');

  const bankInfo = isWaiting && sup ? `
    <div style="margin:8px 14px;padding:10px 12px;background:var(--s2);border-radius:8px;font-size:11px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <span style="color:var(--ink4)">รวมยอดโอนทั้งหมด</span>
        <span style="font-size:14px;font-weight:600" id="th-pw-grand-total-${groupId}">${total?total.toLocaleString()+' ฿':'กรอกราคาเพื่อคำนวณ'}</span>
      </div>
      <div style="border-top:0.5px solid var(--line);padding-top:8px;line-height:1.8">
        <div style="color:var(--ink3)">ธนาคาร <strong>${sup.bank||'-'}</strong></div>
        <div style="color:var(--ink3)">เลขที่บัญชี <strong>${sup.acc_num||'-'}</strong></div>
        <div style="color:var(--ink3)">ชื่อบัญชี <strong>${sup.acc_name||'-'}</strong></div>
      </div>
    </div>` : '';

  let actions = '';
  if (status === 'ordered') {
    actions = `
      <button class="btn btn-sm" onclick="thPwCopyOrder('${groupId}')"><i class="ti ti-copy"></i> คัดลอก</button>
      <button class="btn btn-sm btn-primary" onclick="thPwMoveStep('${groupId}','waiting')"><i class="ti ti-check"></i> สั่งซื้อแล้ว → ส่งเบิก</button>`;
  } else if (status === 'waiting') {
    actions = `
      <button class="btn btn-sm" onclick="thPwAddExtraItem('${groupId}')"><i class="ti ti-plus"></i> เพิ่มรายการ</button>
      <button class="btn btn-sm" onclick="thPwSavePrices('${groupId}')"><i class="ti ti-device-floppy"></i> บันทึกราคา</button>
      <button class="btn btn-sm" onclick="thPwCopyPayment('${groupId}')"><i class="ti ti-copy"></i> คัดลอกใบเบิก</button>
      <div style="margin-left:auto">
        <button class="btn btn-sm btn-primary" onclick="thPwMoveStep('${groupId}','tracking')"><i class="ti ti-check"></i> ชำระแล้ว → ติดตาม</button>
      </div>`;
  } else if (status === 'tracking') {
    const trackUrl = g.items[0]?.tracking_url||'';
    const isUrl = trackUrl.startsWith('http');
    actions = `
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;width:100%">
        <input class="fi" type="date" id="th-pw-arrive-${groupId}" value="${g.items[0]?.expected_arrival_date||''}" style="font-size:11px;width:140px">
        <input class="fi" id="th-pw-track-${groupId}" value="${trackUrl}" style="font-size:11px;flex:1;min-width:120px" placeholder="Tracking URL/เลข">
        <button class="btn btn-sm" onclick="thPwSaveTracking('${groupId}')"><i class="ti ti-device-floppy"></i></button>
        ${trackUrl?`<a href="${isUrl?trackUrl:'https://'+trackUrl}" target="_blank" class="btn btn-sm"><i class="ti ti-external-link"></i></a>`:''}
      </div>
      <button class="btn btn-sm btn-primary" style="margin-top:6px;width:100%" onclick="thPwMoveStep('${groupId}','received')"><i class="ti ti-package-import"></i> รับสินค้าเรียบร้อย</button>`;
  } else if (status === 'received') {
    actions = `<span style="font-size:11px;color:#2d9e6b"><i class="ti ti-check"></i> รับเข้าคลังแล้ว</span>`;
  }

  return `<div style="border:0.5px solid var(--line);border-radius:12px;overflow:hidden;background:var(--surface)">
    <div style="padding:9px 14px;border-bottom:0.5px solid var(--line);display:flex;justify-content:space-between;align-items:center">
      <div>
        <div style="font-size:12px;font-weight:500">${sup?.name||'ไม่ระบุ'}</div>
        <div style="font-size:10px;color:var(--ink4);margin-top:2px;display:flex;flex-wrap:wrap;gap:8px">
          ${sup?.phone?`<span>📞 ${sup.phone}</span>`:''}
          ${sup?.line_id?`<span>LINE: ${sup.line_id}</span>`:''}
          <span>${date} · ${g.items.length} รายการ</span>
        </div>
      </div>
      <div style="display:flex;gap:6px;align-items:center">
        <span style="font-size:10px;padding:2px 8px;border-radius:10px;background:${st.color};color:#fff">${st.label}</span>
        <button style="background:none;border:none;cursor:pointer;color:var(--ink4);font-size:14px" onclick="thPwDeleteGroup('${groupId}')"><i class="ti ti-trash"></i></button>
      </div>
    </div>
    <div style="padding:8px 14px">
      <div style="display:grid;grid-template-columns:${isWaiting?'1fr 55px 90px 85px':'1fr 80px'};gap:6px;font-size:10px;color:var(--ink4);margin-bottom:4px">
        <span>รายการ</span><span style="text-align:right">จำนวน</span>${isWaiting?'<span style="text-align:right">ราคา/หน่วย</span><span style="text-align:right">รวม</span>':''}
      </div>
      ${itemRows}
    </div>
    ${bankInfo}
    <div style="padding:9px 14px;border-top:0.5px solid var(--line);display:flex;gap:6px;flex-wrap:wrap;align-items:center">
      ${actions}
    </div>
  </div>`;
}

function thPwCalcTotal(groupId) {
  const items = thPwOrders.filter(po => (po.po_group_id||`${po.supplier_id}_${po.created_at?.slice(0,10)}`) === groupId);
  let grand = 0;
  items.forEach(po => {
    const price = parseFloat(document.getElementById(`th-pw-price-${po.id}`)?.value)||0;
    const total = price * po.qty;
    const el = document.getElementById(`th-pw-total-${po.id}`);
    if (el) el.textContent = total ? total.toLocaleString()+' ฿' : '-';
    grand += total;
  });
  const grandEl = document.getElementById(`th-pw-grand-total-${groupId}`);
  if (grandEl) grandEl.textContent = grand ? grand.toLocaleString()+' ฿' : 'กรอกราคาเพื่อคำนวณ';
}

async function thPwSavePrices(groupId) {
  const items = thPwOrders.filter(po => (po.po_group_id||`${po.supplier_id}_${po.created_at?.slice(0,10)}`) === groupId);
  await Promise.all(items.map(po => {
    const price = parseFloat(document.getElementById(`th-pw-price-${po.id}`)?.value)||0;
    const total = price * po.qty;
    po.price_per_unit = price; po.total_price = total;
    return sb.from('purchase_orders').update({ price_per_unit:price, total_price:total, updated_at:new Date().toISOString() }).eq('id', po.id);
  }));
  showToast('บันทึกราคาแล้วค่ะ');
  await renderPurchaseOrderPage();
  thPwFilterStep('waiting');
}

async function thPwAddExtraItem(groupId) {
  const name = prompt('ชื่อรายการเพิ่มเติม:');
  if (!name) return;
  const qty = parseFloat(prompt('จำนวน:')||'1')||1;
  const unit = prompt('หน่วย:')||'';
  const items = thPwOrders.filter(po => (po.po_group_id||`${po.supplier_id}_${po.created_at?.slice(0,10)}`) === groupId);
  const supId = items[0]?.supplier_id;
  const poGroupId = items[0]?.po_group_id || groupId;
  await sb.from('purchase_orders').insert({
    supplier_id: supId, po_group_id: poGroupId,
    item_name: name, qty, unit, pay_status: 'waiting', is_active: true,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString()
  });
  showToast(`เพิ่ม "${name}" แล้วค่ะ`);
  await renderPurchaseOrderPage();
  thPwFilterStep('waiting');
}

async function thPwMoveStep(groupId, newStatus) {
  const items = thPwOrders.filter(po => (po.po_group_id||`${po.supplier_id}_${po.created_at?.slice(0,10)}`) === groupId);
  await Promise.all(items.map(po =>
    sb.from('purchase_orders').update({ pay_status:newStatus, updated_at:new Date().toISOString() }).eq('id', po.id)
  ));

  // บวก stock ให้ equip_th เมื่อรับสินค้าเรียบร้อย
  if (newStatus === 'received') {
    for (const po of items) {
      if (!po.item_name || !po.qty) continue;
      const recvQty = parseFloat(po.qty) || 0;
      if (recvQty <= 0) continue;
      const eqItem = masterDB.find(x => x.pg === 'equip_th' && x.name === po.item_name);
      if (eqItem) {
        const ns = eqItem.stock + recvQty;
        await sb.from('items').update({ stock: ns, updated_at: new Date().toISOString() }).eq('code', eqItem.code);
        eqItem.stock = ns;
      }
    }
  }

  showToast('อัปเดตสถานะแล้วค่ะ');
  await renderPurchaseOrderPage();
  thPwFilterStep(newStatus);
}

async function thPwSaveTracking(groupId) {
  const date = document.getElementById(`th-pw-arrive-${groupId}`)?.value||null;
  const url = document.getElementById(`th-pw-track-${groupId}`)?.value.trim()||null;
  const items = thPwOrders.filter(po => (po.po_group_id||`${po.supplier_id}_${po.created_at?.slice(0,10)}`) === groupId);
  await Promise.all(items.map(po =>
    sb.from('purchase_orders').update({ expected_arrival_date:date, tracking_url:url, updated_at:new Date().toISOString() }).eq('id', po.id)
  ));
  showToast('บันทึก tracking แล้วค่ะ');
}

async function thPwDeleteGroup(groupId) {
  if (!confirm('ลบรายการจัดซื้อนี้?')) return;
  const items = thPwOrders.filter(po => (po.po_group_id||`${po.supplier_id}_${po.created_at?.slice(0,10)}`) === groupId);
  await Promise.all(items.map(po => sb.from('purchase_orders').update({ is_active:false }).eq('id', po.id)));
  showToast('ลบแล้วค่ะ');
  await renderPurchaseOrderPage();
  thPwFilterStep(_thPwCurrentStep);
}

function thPwCopyOrder(groupId) {
  const items = thPwOrders.filter(po => (po.po_group_id||`${po.supplier_id}_${po.created_at?.slice(0,10)}`) === groupId);
  const sup = items[0]?.purchase_suppliers;
  const today = new Date().toLocaleDateString('th-TH',{day:'2-digit',month:'long',year:'numeric'});
  const lines = [`ใบสั่งซื้อ — ${sup?.name||''}`, `วันที่ ${today}`, '─'.repeat(30)];
  items.forEach((po,i) => lines.push(`${i+1}. ${po.item_name}  จำนวน ${po.qty} ${po.unit||''}`));
  navigator.clipboard.writeText(lines.join('\n')).then(()=>showToast('คัดลอกแล้วค่ะ'));
}

function thPwCopyPayment(groupId) {
  const items = thPwOrders.filter(po => (po.po_group_id||`${po.supplier_id}_${po.created_at?.slice(0,10)}`) === groupId);
  const sup = items[0]?.purchase_suppliers;
  const liveItems = items.map(po => {
    const price = parseFloat(document.getElementById(`th-pw-price-${po.id}`)?.value)||po.price_per_unit||0;
    return {...po, price_per_unit:price, total_price:price*po.qty};
  });
  const total = liveItems.reduce((s,i)=>s+i.total_price,0);
  const lines = [
    'เบิกค่าวัตถุดิบ', `${sup?.name||''}`, '',
    ...liveItems.map(po=>`- ${po.item_name} จำนวน ${po.qty} ${po.unit||''}${po.price_per_unit?' '+po.price_per_unit.toLocaleString()+' บาท':''}`),
    '', `รวมยอดโอน ${total.toLocaleString()} บาท`, '',
    `ธนาคาร ${sup?.bank||'-'}`,
    `เลขที่บัญชี ${sup?.acc_num||'-'}`,
    `ชื่อบัญชี ${sup?.acc_name||'-'}`,
  ];
  navigator.clipboard.writeText(lines.join('\n')).then(()=>showToast('คัดลอกใบเบิกแล้วค่ะ'));
}

// โหลด purchase_suppliers สำหรับ Tea House
let paymentSuppliersDB = [];
async function loadThPaymentSuppliers() {
  const { data } = await sb.from('purchase_suppliers').select('*').eq('is_active', true).order('name');
  paymentSuppliersDB = data || [];
}


function poRenderCards(div) {
  const dbSupKeys = Object.keys(poGroups).filter(k=>k!=='__noSup__');
  const supKeys   = [...new Set(dbSupKeys)]
    .filter(k=>(poGroups[k]||[]).some(i=>i.belowMin))
    .sort((a,b)=>a.localeCompare(b,'th'));
  const noSup     = (poGroups['__noSup__']||[]).filter(i=>i.belowMin);
  const allKeys   = [...supKeys, ...(noSup.length?['__noSup__']:[])];

  const totalSups  = supKeys.length;
  const needOrder  = Object.values(poGroups).flat().filter(i=>i.belowMin).length;
  const noSupCount = noSup.length;

  const cardsHtml = allKeys.map(key => posBuildCard(key)).join('');

  div.innerHTML = `
    <div class="page-header">
      <div><div class="page-title">รายการจัดซื้อ</div>
        <div class="page-sub">Stock Tea House — รายการที่ถึง Min</div></div>
      <div style="display:flex;gap:6px">
        <button class="btn btn-sm" onclick="poShowAddSupModal()" style="font-size:11px">
          <i class="ti ti-plus"></i> เพิ่มซัพพลายเออร์
        </button>
        <button class="btn btn-sm" onclick="renderPurchaseOrderPage()" style="font-size:11px">
          <i class="ti ti-refresh"></i>
        </button>
        <button class="btn btn-sm btn-primary" onclick="poCopyAll()" style="font-size:11px">
          <i class="ti ti-copy"></i> คัดลอกทั้งหมด
        </button>
      </div>
    </div>
    <div style="display:flex;gap:8px;margin-bottom:14px">
      <div class="card" style="flex:1;padding:8px 12px;text-align:center">
        <div style="font-size:20px;font-weight:500">${totalSups}</div>
        <div style="font-size:10px;color:var(--ink4);margin-top:2px">ซัพพลายเออร์</div>
      </div>
      <div class="card" style="flex:1;padding:8px 12px;text-align:center">
        <div style="font-size:20px;font-weight:500;color:var(--acc)">${needOrder}</div>
        <div style="font-size:10px;color:var(--ink4);margin-top:2px">ต้องสั่งด่วน (≤ Min)</div>
      </div>
      <div class="card" style="flex:1;padding:8px 12px;text-align:center">
        <div style="font-size:20px;font-weight:500;color:var(--ink4)">${noSupCount}</div>
        <div style="font-size:10px;color:var(--ink4);margin-top:2px">ไม่มีซัพพลายเออร์</div>
      </div>
    </div>
    ${cardsHtml}
    <div onclick="poShowAddSupModal()"
      style="border:1.5px dashed var(--line);border-radius:12px;padding:14px;text-align:center;cursor:pointer;color:var(--ink4);font-size:12px;display:flex;align-items:center;justify-content:center;gap:6px;margin-bottom:12px">
      <i class="ti ti-plus"></i> เพิ่มซัพพลายเออร์ใหม่
    </div>

    <!-- Context menu -->
    <div id="po-ctx" style="position:fixed;display:none;background:var(--surface);border:0.5px solid var(--line);border-radius:8px;box-shadow:0 4px 12px rgba(0,0,0,.12);padding:4px;z-index:500;min-width:160px">
      <div onclick="poCtxMove()" style="padding:7px 12px;font-size:12px;cursor:pointer;border-radius:5px;display:flex;align-items:center;gap:8px"
        onmouseover="this.style.background='var(--s2)'" onmouseout="this.style.background=''">
        <i class="ti ti-arrows-transfer-up" style="font-size:13px"></i> ย้ายไปซัพพลายเออร์อื่น
      </div>
      <div onclick="poCtxRemove()" style="padding:7px 12px;font-size:12px;cursor:pointer;border-radius:5px;display:flex;align-items:center;gap:8px;color:#b03030"
        onmouseover="this.style.background='var(--s2)'" onmouseout="this.style.background=''">
        <i class="ti ti-trash" style="font-size:13px"></i> ลบออกจากใบสั่ง
      </div>
    </div>

    <!-- Modal เพิ่ม/แก้ไขซัพพลายเออร์ -->
    <div id="po-sup-modal" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:600;align-items:center;justify-content:center">
      <div style="background:var(--surface);border-radius:12px;border:0.5px solid var(--line);padding:20px;width:320px">
        <div style="font-size:13px;font-weight:500;margin-bottom:12px" id="po-modal-title">เพิ่มซัพพลายเออร์ใหม่</div>
        <div style="margin-bottom:12px">
          <div style="font-size:11px;color:var(--ink4);margin-bottom:4px">ชื่อซัพพลายเออร์</div>
          <input id="po-sup-inp" type="text" placeholder="เช่น Makro เชียงราย"
            style="width:100%;padding:7px 10px;border:0.5px solid var(--line);border-radius:8px;font-size:12px;font-family:inherit;background:var(--surface);color:var(--ink);outline:none"
            onkeydown="if(event.key==='Enter')poConfirmSup()">
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button class="btn btn-sm" onclick="poCloseModal()">ยกเลิก</button>
          <button class="btn btn-sm btn-primary" onclick="poConfirmSup()">บันทึก</button>
        </div>
      </div>
    </div>

    <!-- Modal ย้ายรายการ -->
    <div id="po-move-modal" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:600;align-items:center;justify-content:center">
      <div style="background:var(--surface);border-radius:12px;border:0.5px solid var(--line);padding:20px;width:320px">
        <div style="font-size:13px;font-weight:500;margin-bottom:6px">ย้ายรายการ</div>
        <div style="font-size:11px;color:var(--ink4);margin-bottom:12px" id="po-move-item-name"></div>
        <div style="margin-bottom:12px">
          <div style="font-size:11px;color:var(--ink4);margin-bottom:4px">ย้ายไปยังซัพพลายเออร์</div>
          <select id="po-move-target" style="width:100%;padding:7px 10px;border:0.5px solid var(--line);border-radius:8px;font-size:12px;font-family:inherit;background:var(--surface);color:var(--ink)"></select>
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button class="btn btn-sm" onclick="poCloseMoveModal()">ยกเลิก</button>
          <button class="btn btn-sm btn-primary" onclick="poConfirmMove()">ย้าย</button>
        </div>
      </div>
    </div>`;

  document.addEventListener('click', ()=>{ const m=document.getElementById('po-ctx'); if(m)m.style.display='none'; });
}

function posBuildCard(key) {
  const isNoSup     = key === '__noSup__';
  const groupItems  = poGroups[key] || [];
  const urgentCount = groupItems.filter(i=>i.belowMin).length;
  // ซ่อนการ์ดถ้าไม่มีรายการ belowMin
  if (urgentCount === 0) return '';
  const displayName = isNoSup ? 'ยังไม่มีซัพพลายเออร์' : key;
  const ek2 = key.replace(/'/g,"\\'");
  const bodyId = 'po-body-' + key.replace(/[^a-zA-Z0-9]/g,'_');

  const rows = groupItems.map(item => {
    const sc = item.stock === 0 ? '#b03030' : item.belowMin ? 'var(--acc)' : 'var(--ink4)';
    const urgentBadge = item.belowMin
      ? `<span style="font-size:9px;padding:1px 5px;border-radius:5px;background:#fde8e8;color:#b03030">≤ Min</span>`
      : '';
    return `<div draggable="true"
      ondragstart="poDragStart(event,'${ek2}','${item.code}')"
      ondragover="event.preventDefault()"
      style="display:grid;grid-template-columns:20px 1fr 52px 60px 62px 28px;padding:8px 14px;border-bottom:0.5px solid var(--line);align-items:center;gap:6px"
      id="po-row-${item.code}">
      <div style="cursor:grab;color:var(--ink4);font-size:16px;text-align:center"><i class="ti ti-grip-vertical" aria-hidden="true"></i></div>
      <div>
        <div style="font-size:12px;font-weight:500">${item.name} ${urgentBadge}</div>
        <div style="font-size:10px;color:var(--ink4)">${item.subcat} · ${item.unit}</div>
      </div>
      <div style="text-align:right;font-size:13px;font-weight:500;color:${sc}">${item.stock}</div>
      <div style="text-align:right;font-size:11px;color:var(--ink4)">${item.min}/${item.max}</div>
      <input type="number" min="0" value="${item.qty}"
        style="padding:3px 7px;border:0.5px solid var(--line);border-radius:7px;font-size:12px;text-align:right;background:var(--surface);color:var(--ink);font-family:inherit;width:100%;outline:none"
        oninput="poQtyEdits['${item.code}']=parseFloat(this.value)||0; const g=poGroups['${ek2}'];const it=g&&g.find(x=>x.code==='${item.code}');if(it)it.qty=parseFloat(this.value)||0"
        onfocus="this.select()">
      <button style="background:none;border:none;cursor:pointer;color:var(--ink4);padding:2px 4px;font-size:16px"
        onclick="poOpenCtx(event,'${ek2}','${item.code}')" title="ตัวเลือก">
        <i class="ti ti-dots-vertical" aria-hidden="true"></i>
      </button>
    </div>`;
  }).join('') || `<div style="padding:14px;text-align:center;font-size:11px;color:var(--ink4)">ยังไม่มีรายการ — ลากมาวางได้เลยค่ะ</div>`;

  return `<div style="border:0.5px solid var(--line);border-radius:12px;overflow:hidden;margin-bottom:12px"
    id="po-card-${key.replace(/[^a-zA-Z0-9]/g,'_')}"
    ondragover="poDragOver(event,'${ek2}');event.preventDefault()"
    ondrop="poDrop(event,'${ek2}');event.preventDefault()"
    ondragleave="poDragLeave(event)">
    <div style="padding:9px 14px;background:var(--s2);border-bottom:0.5px solid var(--line);display:flex;align-items:center;justify-content:space-between">
      <div style="display:flex;align-items:center;gap:8px">
        <i class="ti ${isNoSup?'ti-help-circle':'ti-building-store'}" aria-hidden="true" style="font-size:13px;color:var(--ink4)"></i>
        <span style="font-size:12px;font-weight:500">${displayName}</span>
        <span style="font-size:10px;background:var(--s2);border:0.5px solid var(--line);padding:1px 7px;border-radius:10px;color:var(--ink4)">${groupItems.length} รายการ</span>
        ${urgentCount?`<span style="font-size:9px;padding:1px 6px;border-radius:5px;background:#fde8e8;color:#b03030">${urgentCount} ด่วน</span>`:''}
      </div>
      <div style="display:flex;gap:5px">
        ${!isNoSup?`<button class="btn btn-sm" onclick="poEditSup('${ek2}')" style="font-size:10px"><i class="ti ti-edit"></i></button>`:''}
        <button class="btn btn-sm" onclick="poCopyCardByKey('${ek2}');" style="font-size:10px">
          <i class="ti ti-copy"></i> คัดลอก
        </button>
        <button onclick="poDeleteCard('${ek2}')"
          style="font-size:10px;padding:3px 9px;border-radius:6px;background:transparent;color:#b03030;border:0.5px solid #e8a0a0;cursor:pointer;font-family:inherit">
          <i class="ti ti-trash"></i>
        </button>
      </div>
    </div>
    <div style="display:grid;grid-template-columns:20px 1fr 52px 60px 62px 28px;padding:4px 14px;font-size:10px;color:var(--ink4);border-bottom:0.5px solid var(--line);background:var(--s2)">
      <span></span><span>รายการ</span><span style="text-align:right">Stock</span><span style="text-align:right">Min/Max</span><span style="text-align:right">สั่ง</span><span></span>
    </div>
    <div style="padding:6px 14px;background:var(--s2);border-bottom:0.5px solid var(--line);display:flex;gap:6px;align-items:center">
      <div style="position:relative;flex:1">
        <input type="text" placeholder="ค้นหาเพิ่มรายการ..."
          style="width:100%;padding:5px 10px;border:0.5px solid var(--line);border-radius:7px;font-size:11px;font-family:inherit;background:var(--surface);color:var(--ink);outline:none"
          oninput="poFilterItems('${ek2}',this.value)"
          onfocus="poFilterItems('${ek2}',this.value)"
          id="po-search-${key.replace(/[^a-zA-Z0-9]/g,'_')}">
        <div id="po-drop-${key.replace(/[^a-zA-Z0-9]/g,'_')}"
          style="display:none;position:absolute;top:100%;left:0;right:0;background:var(--surface);border:0.5px solid var(--line);border-radius:8px;box-shadow:0 4px 12px rgba(0,0,0,.1);z-index:400;max-height:200px;overflow-y:auto;margin-top:2px">
        </div>
      </div>
    </div>
    ${rows}
    <div style="padding:7px 14px;background:var(--s2);border-top:0.5px solid var(--line);display:flex;justify-content:flex-end">
      <button class="btn btn-sm btn-primary" onclick="poCopyCardByKey('${ek2}')" style="font-size:11px">
        <i class="ti ti-copy"></i> คัดลอกใบสั่ง
      </button>
    </div>
  </div>`;
}

let poEditingSupKey = null;
function poShowAddSupModal() {
  poEditingSupKey = null;
  document.getElementById('po-modal-title').textContent = 'เพิ่มซัพพลายเออร์ใหม่';
  document.getElementById('po-sup-inp').value = '';
  document.getElementById('po-sup-modal').style.display = 'flex';
  setTimeout(()=>document.getElementById('po-sup-inp').focus(), 100);
}

function poEditSup(key) {
  poEditingSupKey = key;
  document.getElementById('po-modal-title').textContent = 'แก้ไขชื่อซัพพลายเออร์';
  document.getElementById('po-sup-inp').value = key;
  document.getElementById('po-sup-modal').style.display = 'flex';
  setTimeout(()=>document.getElementById('po-sup-inp').focus(), 100);
}
function poCloseModal() { document.getElementById('po-sup-modal').style.display = 'none'; }
function poCloseMoveModal() { document.getElementById('po-move-modal').style.display = 'none'; }

async function poConfirmSup() {
  const name = document.getElementById('po-sup-inp').value.trim();
  if (!name) { showToast('กรุณากรอกชื่อซัพพลายเออร์ค่ะ','err'); return; }
  if (poEditingSupKey !== null) {
    const items = poGroups[poEditingSupKey] || [];
    delete poGroups[poEditingSupKey];
    poGroups[name] = items;
    await Promise.all(items.map(i => sb.from('items').update({ supplier_name: name }).eq('code', i.code)));
    await sb.from('purchase_suppliers').update({ name }).eq('name', poEditingSupKey);
  } else {
    if (!poGroups[name]) poGroups[name] = [];
    await sb.from('purchase_suppliers').upsert({ name, is_active: true }, { onConflict: 'name' });
  }
  poCloseModal();
  const div = document.getElementById('page-alert-purchase');
  poRenderCards(div);
}

function poOpenCtx(e, key, code) {
  e.stopPropagation();
  poCtxSupKey = key; poCtxCode = code;
  const m = document.getElementById('po-ctx');
  if (!m) return;
  m.style.display = 'block';
  m.style.left = Math.min(e.pageX, window.innerWidth-170)+'px';
  m.style.top  = e.pageY+'px';
}

function poCtxMove() {
  const items = poGroups[poCtxSupKey]||[];
  const item = items.find(i=>i.code===poCtxCode);
  if (!item) return;
  document.getElementById('po-move-item-name').textContent = item.name;
  const sel = document.getElementById('po-move-target');
  const keys = Object.keys(poGroups).filter(k=>k!==poCtxSupKey);
  sel.innerHTML = keys.map(k=>`<option value="${k.replace(/"/g,'&quot;')}">${k==='__noSup__'?'ไม่มีซัพพลายเออร์':k}</option>`).join('');
  document.getElementById('po-move-modal').style.display = 'flex';
}

async function poConfirmMove() {
  const targetKey = document.getElementById('po-move-target').value;
  const fromItems = poGroups[poCtxSupKey]||[];
  const idx = fromItems.findIndex(i=>i.code===poCtxCode);
  if (idx < 0) return;
  const [item] = fromItems.splice(idx, 1);
  if (!poGroups[targetKey]) poGroups[targetKey] = [];
  poGroups[targetKey].push(item);
  if (poManualItems[poCtxSupKey]) poManualItems[poCtxSupKey] = poManualItems[poCtxSupKey].filter(i=>i.code!==item.code);
  if (!poManualItems[targetKey]) poManualItems[targetKey] = [];
  if (!poManualItems[targetKey].find(i=>i.code===item.code)) poManualItems[targetKey].push(item);
  const newSup = targetKey === '__noSup__' ? null : targetKey;
  await sb.from('items').update({ supplier_name: newSup }).eq('code', item.code);
  poCloseMoveModal();
  const div = document.getElementById('page-alert-purchase');
  poRenderCards(div);
}

function poCtxRemove() {
  const items = poGroups[poCtxSupKey]||[];
  poGroups[poCtxSupKey] = items.filter(i=>i.code!==poCtxCode);
  if (poManualItems[poCtxSupKey]) poManualItems[poCtxSupKey] = poManualItems[poCtxSupKey].filter(i=>i.code!==poCtxCode);
  const div = document.getElementById('page-alert-purchase');
  poRenderCards(div);
}

async function poDeleteCard(key) {
  const displayName = key === '__noSup__' ? 'ไม่มีซัพพลายเออร์' : key;
  if (!confirm(`ลบการ์ด "${displayName}" ออกจากรายการจัดซื้อ?`)) return;
  delete poGroups[key];
  delete poManualItems[key];
  if (key !== '__noSup__') await sb.from('purchase_suppliers').update({ is_active: false }).eq('name', key);
  const div = document.getElementById('page-alert-purchase');
  poRenderCards(div);
  showToast(`ลบการ์ด "${displayName}" แล้วค่ะ`);
}

function poDragStart(e, key, code) { poDragSup=key; poDragCode=code; e.dataTransfer.effectAllowed='move'; }
function poDragOver(e, key) { const card=e.currentTarget; if(card) card.style.outline='2px solid var(--acc)'; }
function poDragLeave(e) { const card=e.currentTarget; if(card) card.style.outline=''; }
async function poDrop(e, targetKey) {
  const card=e.currentTarget; if(card) card.style.outline='';
  if (!poDragCode || poDragSup===targetKey) return;
  const fromItems=poGroups[poDragSup]||[];
  const idx=fromItems.findIndex(i=>i.code===poDragCode);
  if (idx<0) return;
  const [item]=fromItems.splice(idx,1);
  if (!poGroups[targetKey]) poGroups[targetKey]=[];
  poGroups[targetKey].push(item);
  if (poManualItems[poDragSup]) poManualItems[poDragSup]=poManualItems[poDragSup].filter(i=>i.code!==item.code);
  if (!poManualItems[targetKey]) poManualItems[targetKey]=[];
  if (!poManualItems[targetKey].find(i=>i.code===item.code)) poManualItems[targetKey].push(item);
  const newSup=targetKey==='__noSup__'?null:targetKey;
  await sb.from('items').update({ supplier_name:newSup }).eq('code',item.code);
  poDragSup=null; poDragCode=null;
  const div=document.getElementById('page-alert-purchase');
  poRenderCards(div);
}

function poFilterItems(key, q) {
  const existingCodes = new Set((poGroups[key]||[]).map(i=>i.code));
  const thItems = masterDB.filter(m =>
    m.pg === 'teahouse' && m.is_active !== false &&
    !existingCodes.has(m.code) &&
    (!q || m.name.toLowerCase().includes(q.toLowerCase()) || (m.subcat||'').toLowerCase().includes(q.toLowerCase()))
  ).slice(0, 20);
  const dropId = 'po-drop-' + key.replace(/[^a-zA-Z0-9]/g,'_');
  const drop = document.getElementById(dropId);
  if (!drop) return;
  drop.style.display = 'block';
  if (!thItems.length) { drop.innerHTML = `<div style="padding:12px;text-align:center;font-size:11px;color:var(--ink4)">ไม่พบรายการค่ะ</div>`; return; }
  drop.innerHTML = thItems.map(m => {
    const eq = masterDB.find(x=>x.pg==='equip_th' && x.name===m.name);
    const useStock = eq ? eq.stock : m.stock;
    const useMin   = eq ? (eq.min||0) : (m.min||0);
    const useMax   = eq ? (eq.max||0) : (m.max||0);
    const sc = useStock===0?'#b03030':useStock<=useMin?'var(--acc)':'#2d6a0f';
    const ek = key.replace(/'/g,"\\'");
    return `<div onclick="poAddItemToCard('${ek}','${m.code}')"
      style="padding:8px 12px;cursor:pointer;display:flex;justify-content:space-between;align-items:center;border-bottom:0.5px solid var(--line)"
      onmouseover="this.style.background='var(--s2)'" onmouseout="this.style.background=''">
      <div>
        <div style="font-size:12px;font-weight:500">${m.name}</div>
        <div style="font-size:10px;color:var(--ink4)">${m.subcat||''} · Min ${useMin} / Max ${useMax}</div>
      </div>
      <div style="font-size:11px;font-weight:500;color:${sc};flex-shrink:0;margin-left:8px">Stock ${useStock}</div>
    </div>`;
  }).join('');
}

async function poAddItemToCard(key, code) {
  const m = masterDB.find(x=>x.code===code&&x.pg==='teahouse');
  if (!m) return;
  const eq = masterDB.find(x=>x.pg==='equip_th' && x.name===m.name);
  const useStock = eq ? eq.stock : m.stock;
  const useMin   = eq ? (eq.min||0) : (m.min||0);
  const useMax   = eq ? (eq.max||0) : (m.max||0);
  const belowMin = useStock <= useMin;
  const qty = poQtyEdits[code] !== undefined ? poQtyEdits[code] : Math.max(0, useMax - useStock);
  const itemData = { code:m.code, name:m.name, subcat:m.subcat||'', unit:m.unit||'', stock:useStock, min:useMin, max:useMax, qty, belowMin };
  if (!poGroups[key]) poGroups[key] = [];
  if (!poGroups[key].find(i=>i.code===code)) { poGroups[key].push(itemData); }
  if (!poManualItems[key]) poManualItems[key] = [];
  if (!poManualItems[key].find(i=>i.code===code)) poManualItems[key].push(itemData);
  const newSup = key === '__noSup__' ? null : key;
  await sb.from('items').update({ supplier_name: newSup }).eq('code', code);
  if (m) m.supplier_name = newSup;
  setTimeout(()=>{
    const rowEl = document.getElementById('po-addrow-'+key.replace(/[^a-zA-Z0-9]/g,'_'));
    if (rowEl) rowEl.style.display = 'none';
    const inp = document.getElementById('po-search-'+key.replace(/[^a-zA-Z0-9]/g,'_'));
    if (inp) inp.value='';
    const dropEl = document.getElementById('po-drop-'+key.replace(/[^a-zA-Z0-9]/g,'_'));
    if (dropEl) dropEl.style.display = 'none';
  }, 80);
  const div = document.getElementById('page-alert-purchase');
  poRenderCards(div);
}

function poCopyCardByKey(key) {
  const groupItems = poGroups[key]||[];
  const displayName = key==='__noSup__'?'ไม่มีซัพพลายเออร์':key;
  const today = new Date().toLocaleDateString('th-TH',{day:'2-digit',month:'long',year:'numeric'});
  const lines = [`ใบสั่งซื้อ — ${displayName}`,`วันที่ ${today}`,'─'.repeat(28)];
  groupItems.forEach((m,i)=>lines.push(`${i+1}. ${m.name}  ${m.qty} ${m.unit}`));
  navigator.clipboard.writeText(lines.join('\n')).then(()=>showToast('คัดลอกใบสั่งแล้วค่ะ'));
}

function poCopyAll() {
  const today = new Date().toLocaleDateString('th-TH',{day:'2-digit',month:'long',year:'numeric'});
  const lines = [`ใบสั่งซื้อทั้งหมด — ${today}`];
  Object.entries(poGroups).forEach(([key,items])=>{
    if (!items.length) return;
    const name = key==='__noSup__'?'ไม่มีซัพพลายเออร์':key;
    lines.push(`\n【 ${name} 】`);
    items.forEach((m,i)=>lines.push(`${i+1}. ${m.name}  ${m.qty} ${m.unit}`));
  });
  navigator.clipboard.writeText(lines.join('\n')).then(()=>showToast('คัดลอกทั้งหมดแล้วค่ะ'));
}

function poGoMaster() {
  switchPage('master');
  showToast('กรอก supplier_name ในหน้า Master ได้เลยค่ะ');
}



function dscCopy() {
  const today = new Date().toLocaleDateString('th-TH',{day:'2-digit',month:'long',year:'numeric'});
  const lines = [`ตรวจนับ ${today}`,'─'.repeat(28)];
  Object.entries(dscData).forEach(([code,entry]) => {
    const m = masterDB.find(x=>x.code===code);
    if (!m||entry.actual==='') return;
    const note = entry.note ? `  (${entry.note})` : '';
    lines.push(`${m.name}  ${entry.actual} ${m.unit||''}${note}`);
  });
  navigator.clipboard.writeText(lines.join('\n')).then(()=>showToast('คัดลอกแล้วค่ะ'));
}

/* ═══════════════════════════════════════════
   BOOTH BORROW MODULE — ยืม-คืน Booth | Workshop
   (ใช้แทนบล็อกเดิมตั้งแต่คอมเมนต์ "BOOTH BORROW MODULE" ถึงจบ bbConfirmReturn)

   แยกเป็น 2 ส่วน แต่ละส่วนมีสถานะ ปุ่มยืนยัน และชื่อผู้จัดของตัวเอง
   - store   อุปกรณ์สโตว์ ................ เจ้าหน้าที่ Tea House จัด → หัก/บวกคลัง Tea House
   - product สินค้าสำเร็จรูปและชาสำหรับใช้ชง . เจ้าหน้าที่คลังจัด → หัก/บวกคลัง Factory
   คอลัมน์: เบิก | คืน | นับจริง | ส่วนต่าง   (บวกสต็อกกลับตาม "นับจริง")
   ต้องรัน booth_borrow_migration.sql ก่อนใช้
═══════════════════════════════════════════ */

let bbBorrows  = [];
let bbShowForm = false;
let bbSchemaOk = true;
let bbOpen = new Set();      // id ใบยืมที่กางอยู่
let bbFMap = {};             // TH code -> Factory code
let bbLotsByF = {};          // Factory code -> [lots]
let bbInit = false;
let bbTab = 'open';           // open = ใบที่ยังไม่ปิด / history = คืนครบ-ปิดยอดแล้ว
let bbQ = '';                // คำค้นหา

const BB_SECTIONS = {
  store:   { label:'อุปกรณ์สโตว์',                          who:'เจ้าหน้าที่ Tea House', target:'คลัง Tea House', borrowLbl:'เบิก' },
  product: { label:'สินค้าสำเร็จรูปและชาสำหรับใช้ชง',        who:'เจ้าหน้าที่คลัง',       target:'คลัง Factory',   borrowLbl:'เบิก' }
};
const BB_STATUS = {
  draft:    { label:'ร่าง (ยังไม่เบิก)', color:'#555',    bg:'var(--s2)' },
  active:   { label:'เบิกแล้ว',           color:'#7a5900', bg:'#fff8e8' },
  partial:  { label:'นับคืนบางส่วน',      color:'#7a2020', bg:'#fde8e8' },
  returned: { label:'คืนครบแล้ว',         color:'#2d4a0f', bg:'#f0f5ec' },
  diff:     { label:'ปิดยอด (มีส่วนต่าง)', color:'#7a4a00', bg:'#fff0dc' },
  legacy:   { label:'รายการเดิม',         color:'#555',    bg:'var(--s2)' }
};

function bbEsc(s) {
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
const bbItems = (b, sec) => (b.booth_borrow_items||[]).filter(i => i.section === sec);
const bbSecStatus = (b, sec) => b[sec + '_status'] || 'legacy';

/* จัดกลุ่มรายการตามหมวดหมู่ (subcat ของ master) — เรียงหมวดตามชื่อ, ในหมวดเรียงตาม seq */
const BB_CUSTOM = '__custom__';
let bbLogOpen = new Set();   // id รายการที่กางดู "เพิ่มเมื่อไหร่บ้าง"
function bbToggleLog(id) { if (bbLogOpen.has(id)) bbLogOpen.delete(id); else bbLogOpen.add(id); bbKeepScroll(bbRender); }
function bbLogHTML(i) {
  const log = Array.isArray(i.qty_log) ? i.qty_log : [];
  if (log.length < 2) return '';
  const open = bbLogOpen.has(i.id);
  const fmt = a => { if (!a) return '—'; const d = new Date(a); return isNaN(d) ? '—' : d.toLocaleString('th-TH',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}); };
  const lines = open ? log.map((e, n) => `<div style="padding-left:10px">ครั้งที่ ${n + 1} · ${fmt(e.at)} · +${e.qty}</div>`).join('') : '';
  return `<div style="padding:0 12px 6px;font-size:10px;color:var(--ink4)">
    <span onclick="bbToggleLog(${i.id})" style="cursor:pointer;color:#013c58">${open ? '▾' : '▸'} เพิ่ม ${log.length} ครั้ง (รวม ${i.qty_borrowed ?? 0})</span>${lines}</div>`;
}
let bbSkip = new Set();   // id รายการที่ติ๊กออก (รอของ) — ไม่เบิกในรอบนี้
const bbPending = i => (i.qty_borrowed || 0) > (i.qty_out_applied || 0);
function bbToggleSkip(id, on) { if (on) bbSkip.delete(id); else bbSkip.add(id); bbKeepScroll(bbRender); }

const bbIsCustom = i => !i.item_code || i.item_code === BB_CUSTOM;

function bbCatOf(i) {
  if (bbIsCustom(i)) return 'รายการนอกคลัง';
  const m = masterDB.find(x => x.code === i.item_code);
  return (m && m.subcat) || 'ไม่มีหมวดหมู่';
}
function bbGroupByCat(items) {
  const seqOf = i => { const m = masterDB.find(x => x.code === i.item_code); return m && m.seq != null ? m.seq : 1e9; };
  const map = new Map();
  items.forEach(i => { const c = bbCatOf(i); if (!map.has(c)) map.set(c, []); map.get(c).push(i); });
  return [...map.entries()]
    .sort((a, b) => ((a[0] === 'ไม่มีหมวดหมู่') + 2 * (a[0] === 'รายการนอกคลัง')) - ((b[0] === 'ไม่มีหมวดหมู่') + 2 * (b[0] === 'รายการนอกคลัง')) || a[0].localeCompare(b[0], 'th'))
    .map(([cat, list]) => ({ cat, items: list.slice().sort((x, y) => seqOf(x) - seqOf(y) || String(x.item_name).localeCompare(String(y.item_name), 'th')) }));
}

function bbOverallStatus(b) {
  const sts = ['store','product'].filter(s => bbItems(b,s).length).map(s => bbSecStatus(b,s));
  if (!sts.length || sts.every(s => s === 'legacy')) return b.status || 'active';
  if (sts.every(s => s === 'returned' || s === 'diff' || s === 'legacy')) return sts.includes('diff') ? 'diff' : 'returned';
  if (sts.some(s => ['partial','returned','diff'].includes(s))) return 'partial';
  return 'active';
}

async function bbKeepScroll(fn) {
  const y = window.scrollY;
  await fn();
  requestAnimationFrame(() => window.scrollTo(0, y));
}

async function bbPersistItem(item, patch) {
  const { error } = await sb.from('booth_borrow_items')
    .update({ ...patch, updated_at: new Date().toISOString() }).eq('id', item.id);
  if (error) { showToast('บันทึกไม่สำเร็จ: ' + error.message, 'err'); return false; }
  Object.assign(item, patch);
  return true;
}

async function bbPersistBorrow(b, patch) {
  const { error } = await sb.from('booth_borrows')
    .update({ ...patch, updated_at: new Date().toISOString() }).eq('id', b.id);
  if (error) { showToast('บันทึกไม่สำเร็จ: ' + error.message, 'err'); return false; }
  Object.assign(b, patch);
  return true;
}

async function bbSyncOverall(b) {
  const o = bbOverallStatus(b);
  const mapped = (o === 'diff') ? 'returned' : o;      // คอลัมน์ status เดิมมีแค่ active/partial/returned
  if (b.status !== mapped) await bbPersistBorrow(b, { status: mapped });
}

async function bbLoadBorrows() {
  const { data } = await sb.from('booth_borrows')
    .select('*, booth_borrow_items(*)')
    .order('created_at', { ascending: false });
  bbBorrows = data || [];
  const probe = await sb.from('booth_borrows').select('store_status').limit(1);
  bbSchemaOk = !probe.error;
  if (!bbInit) { bbInit = true; if (bbBorrows[0]) bbOpen.add(bbBorrows[0].id); }
  await bbLoadLotInfo();
}

function bbNeedsLot(item) {
  const m = masterDB.find(x => x.code === item.item_code);
  return !!(m && m.pg === 'finish' && itemHasLot(m));
}

async function bbLoadLotInfo() {
  try {
    const items = bbBorrows.flatMap(b => bbItems(b, 'product')).filter(bbNeedsLot);
    if (!items.length) return;
    const map = await bbFactoryMap(items);
    Object.assign(bbFMap, map);
    const codes = [...new Set(Object.values(map))];
    if (!codes.length) return;
    const { data } = await sbFactory.from('lots').select('id,item_code,lot_sw,stock')
      .in('item_code', codes).gt('stock', 0).order('lot_sw', { ascending:true }).order('id', { ascending:true });
    bbLotsByF = {};
    (data || []).forEach(l => (bbLotsByF[l.item_code] = bbLotsByF[l.item_code] || []).push(l));
  } catch (e) { console.warn('bbLoadLotInfo', e); }
}

function bbLotLabel(l) {
  const d = l.lot_sw ? new Date(l.lot_sw).toLocaleDateString('th-TH',{day:'2-digit',month:'short',year:'2-digit'}) : ('#' + l.id);
  return `lot ${d} · เหลือ ${parseFloat(l.stock) || 0}`;
}

async function bbPickLot(itemId, val) {
  const item = bbBorrows.flatMap(b => b.booth_borrow_items || []).find(i => i.id === itemId);
  if (!item) return;
  if ((item.qty_out_applied || 0) > 0) { showToast('เบิกไปแล้ว เปลี่ยน lot ไม่ได้','err'); return bbKeepScroll(bbRender); }
  const ok = await bbPersistItem(item, { pick_lot_id: val ? parseInt(val, 10) : null });
  if (!ok) item.pick_lot_id = null;
  bbKeepScroll(bbRender);
}

/* ───────────── Checklist: พิมพ์ / คัดลอก ───────────── */

function bbDateTH(d) {
  return d ? new Date(d).toLocaleDateString('th-TH',{day:'2-digit',month:'short',year:'numeric'}) : '—';
}

function bbItemLotText(i) {
  if (bbNeedsLot && i.section === 'product' && bbNeedsLot(i)) {
    if ((i.out_lots || []).length) return (i.out_lots).map(l => `lot ${l.lot_sw || l.id}`).join(', ');
    const f = bbFMap[i.item_code];
    const L = (bbLotsByF[f] || []).find(l => l.id === i.pick_lot_id);
    return L ? bbLotLabel(L).replace(/ · เหลือ.*/, '') : '';
  }
  return '';
}

function bbChecklistData(borrowId, sec) {
  const b = bbBorrows.find(x => x.id === borrowId);
  if (!b) return null;
  const secs = sec === 'all' ? ['store','product'] : [sec];
  return { b, groups: secs.map(k => ({ key:k, cfg:BB_SECTIONS[k], by:(b[k + '_borrow_by'] || ''), items:bbItems(b, k) })) };
}

function bbChecklistText(borrowId, sec) {
  const d = bbChecklistData(borrowId, sec);
  if (!d) return '';
  const { b, groups } = d;
  let t = `📦 เตรียมของ: ${b.title}\nยืม ${bbDateTH(b.borrow_date)} · กำหนดคืน ${bbDateTH(b.return_due)}\nผู้ยืม: ${b.borrower_name || '—'}\n`;
  groups.forEach(g => {
    t += `\n【${g.cfg.label}】${g.cfg.who}${g.by ? ' · ผู้จัด ' + g.by : ''}\n`;
    if (!g.items.length) t += '(ไม่มีรายการ)\n';
    bbGroupByCat(g.items).forEach(grp => {
      t += `\n▸ ${grp.cat}\n`;
      grp.items.forEach(i => {
        const lot = bbItemLotText(i);
        t += `☐ ${i.item_name} × ${i.qty_borrowed ?? 0}${lot ? ' (' + lot + ')' : ''}\n`;
      });
    });
  });
  return t.trim();
}

async function bbCopyChecklist(borrowId, sec) {
  const text = bbChecklistText(borrowId, sec);
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (_) {}
    ta.remove();
  }
  showToast('คัดลอกรายการแล้ว นำไปวางส่งให้พนักงานได้เลย');
}

function bbPrintChecklist(borrowId, sec) {
  const d = bbChecklistData(borrowId, sec);
  if (!d) return;
  const { b, groups } = d;
  const blocks = groups.map(g => {
    let n = 0;
    const rows = bbGroupByCat(g.items).map(grp => `<tr><td colspan="6" class="cat">${bbEsc(grp.cat)} (${grp.items.length})</td></tr>` + grp.items.map(i => {
      const lot = bbItemLotText(i);
      n++;
      return `<tr><td class="c">${n}</td><td>${bbEsc(i.item_name)}${lot ? `<div class="s">${bbEsc(lot)}</div>` : ''}</td>
        <td class="r">${i.qty_borrowed ?? 0}</td><td class="box"></td><td class="box"></td><td class="box"></td></tr>`;
    }).join('')).join('') || '<tr><td colspan="6" class="c">ไม่มีรายการ</td></tr>';
    return `<h2>${bbEsc(g.cfg.label)} <span class="s">${bbEsc(g.cfg.who)}${g.by ? ' · ผู้จัด ' + bbEsc(g.by) : ''}</span></h2>
      <table><thead><tr><th style="width:28px">#</th><th>รายการ</th><th style="width:60px">เบิก</th><th style="width:60px">เตรียม ✓</th><th style="width:70px">นับจริง</th><th style="width:60px">คืน ✓</th></tr></thead>
      <tbody>${rows}</tbody></table>
      <div class="sign">ผู้จัด: ____________________ &nbsp;&nbsp; ผู้ตรวจ/รับคืน: ____________________ &nbsp;&nbsp; วันที่: ____________</div>`;
  }).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Checklist ${bbEsc(b.title)}</title>
    <style>
      body{font-family:'Sarabun','Noto Sans Thai',Tahoma,sans-serif;font-size:13px;color:#111;margin:18px}
      h1{font-size:18px;margin:0 0 4px} h2{font-size:14px;margin:18px 0 6px}
      .m{font-size:12px;color:#444;margin-bottom:4px} .s{font-size:11px;color:#666;font-weight:400}
      table{border-collapse:collapse;width:100%} th,td{border:1px solid #444;padding:6px 8px;vertical-align:top}
      th{background:#eee;font-size:12px} .c{text-align:center} .r{text-align:right} .box{height:26px}
      .cat{background:#f4f4f4;font-weight:600;font-size:12px} .sign{margin-top:14px;font-size:12px} @media print{body{margin:8mm}}
    </style></head><body>
    <h1>Checklist เตรียม/ตรวจของ: ${bbEsc(b.title)}</h1>
    <div class="m">ยืม ${bbDateTH(b.borrow_date)} · กำหนดคืน ${bbDateTH(b.return_due)} · ผู้ยืม ${bbEsc(b.borrower_name || '—')}</div>
    ${blocks}</body></html>`;
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
  setTimeout(() => {
    f.contentWindow.focus(); f.contentWindow.print();
    setTimeout(() => f.remove(), 2000);
  }, 300);
}

/* ───────────── แจ้งเตือนครบกำหนดคืน ───────────── */

let bbDueTimer = null;

function bbTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

let bbDueCache = [];   // ใบยืมที่ครบกำหนด/เกินกำหนดและยังไม่ได้คืน (ใช้กับกระดิ่งด้วย)

async function bbFetchDue() {
  try {
    if (!currentUser) return bbDueCache;
    const today = bbTodayStr();
    const { data, error } = await sb.from('booth_borrows')
      .select('id,title,return_due,borrower_name,store_status,product_status')
      .lte('return_due', today).order('return_due', { ascending:true });
    if (error || !data) return bbDueCache;
    bbDueCache = data.filter(b => ['active','partial'].includes(b.store_status) || ['active','partial'].includes(b.product_status));
  } catch (e) { console.warn('bbFetchDue', e); }
  return bbDueCache;
}

async function bbCheckDue() {
  if (document.getElementById('bb-due-modal')) return;
  const pending = await bbFetchDue();
  checkAlerts();
  if (pending.length) bbShowDuePopup(pending, bbTodayStr());
}

function bbShowDuePopup(list, today) {
  const days = d => Math.round((new Date(today) - new Date(d)) / 86400000);
  const secTxt = b => [
    ['active','partial'].includes(b.store_status) ? 'อุปกรณ์สโตว์' : '',
    ['active','partial'].includes(b.product_status) ? 'สินค้าสำเร็จรูป/ชาชง' : ''
  ].filter(Boolean).join(' + ');
  const rows = list.map(b => {
    const n = days(b.return_due);
    const tag = n > 0 ? `<span style="color:var(--red);font-weight:600">เกินกำหนด ${n} วัน</span>` : `<span style="color:#7a5900;font-weight:600">ครบกำหนดวันนี้</span>`;
    return `<div onclick="bbDueOpen(${b.id})" style="padding:9px 10px;border:0.5px solid var(--line);border-radius:8px;margin-bottom:6px;cursor:pointer">
      <div style="font-size:12px;font-weight:500">${bbEsc(b.title)}</div>
      <div style="font-size:10px;color:var(--ink4);margin-top:2px">${tag} · ผู้ยืม ${bbEsc(b.borrower_name || '—')} · ยังไม่ได้คืน: ${secTxt(b)}</div>
    </div>`;
  }).join('');
  const m = document.createElement('div');
  m.className = 'modal-wrap show';
  m.id = 'bb-due-modal';
  m.innerHTML = `<div class="modal" style="max-width:420px;width:95%">
    <div style="font-size:14px;font-weight:600;margin-bottom:4px"><i class="ti ti-bell-ringing" style="color:var(--red)"></i> ถึงกำหนดคืนของ ยืม-คืน Booth | Workshop</div>
    <div style="font-size:11px;color:var(--ink4);margin-bottom:10px">ยังไม่ได้รับของคืน ${list.length} รายการ จะแจ้งเตือนอีกจนกว่าจะนับคืนเรียบร้อย</div>
    <div style="max-height:50vh;overflow-y:auto">${rows}</div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;padding-top:12px;border-top:1px solid var(--line)">
      <button class="btn btn-sm" onclick="document.getElementById('bb-due-modal').remove()">ไว้ก่อน</button>
      <button class="btn btn-primary btn-sm" onclick="bbDueOpen(${list[0].id})">ไปหน้ายืม-คืน</button>
    </div>
  </div>`;
  document.body.appendChild(m);
}

function bbDueOpen(id) {
  document.getElementById('bb-due-modal')?.remove();
  document.getElementById('alertPanelWrap')?.classList.remove('show');
  bbOpen.add(id);
  switchPage('booth-borrow');
}

function bbStartDueWatch() {
  setTimeout(bbCheckDue, 2500);
  if (!bbDueTimer) bbDueTimer = setInterval(bbCheckDue, 30 * 60 * 1000);
}

function bbToggle(id) {
  if (bbOpen.has(id)) bbOpen.delete(id); else bbOpen.add(id);
  bbKeepScroll(bbRender);
}

async function renderBoothBorrowPage() {
  const div = document.getElementById('page-booth-borrow');
  if (!div) return;
  div.innerHTML = `<div style="padding:24px;text-align:center;color:var(--ink4)"><i class="ti ti-loader" style="font-size:24px"></i></div>`;
  await bbLoadBorrows();
  bbRender();
}

/* ───────────── วาดหน้า ───────────── */

function bbSectionHTML(b, sec) {
  const cfg    = BB_SECTIONS[sec];
  const items  = bbItems(b, sec);
  const st     = bbSecStatus(b, sec);
  const sc     = BB_STATUS[st] || BB_STATUS.legacy;
  const locked = (st === 'legacy' || st === 'returned' || st === 'diff');
  const canAdd = (st === 'draft' || st === 'active' || st === 'partial');
  const grid   = 'grid-template-columns:1fr 54px 54px 58px 54px 24px';
  const inp    = 'padding:3px 6px;border:0.5px solid var(--line);border-radius:5px;font-size:11px;text-align:right;width:100%;';

  const catHead = (cat, n) => `<div style="padding:5px 12px;background:var(--s2);border-bottom:0.5px solid var(--line);font-size:10px;font-weight:600;color:var(--ink3)">${bbEsc(cat)} <span style="font-weight:400;color:var(--ink4)">(${n})</span></div>`;
  const rowHTML = i => {
    const out        = (i.qty_out_applied || 0) > 0;
    const editBorrow = !locked && !out;
    const editReturn = !locked && out;
    const counted    = i.qty_counted;
    const diff       = (counted === null || counted === undefined) ? null : ((i.qty_borrowed || 0) - counted);
    const diffTxt    = diff === null ? '—' : diff;
    const diffColor  = diff === null ? 'var(--ink4)' : (diff > 0 ? 'var(--red)' : '#2d4a0f');
    let lotRow = '';
    if (sec === 'product' && bbNeedsLot(i)) {
      const fcode = bbFMap[i.item_code];
      if (out) {
        const used = (i.out_lots || []).map(l => `lot ${l.lot_sw || l.id} (${l.qty})`).join(', ');
        lotRow = `<div style="padding:0 12px 8px;font-size:10px;color:var(--ink4)">หักจาก ${bbEsc(used || '—')}</div>`;
      } else if (!fcode) {
        lotRow = `<div style="padding:0 12px 8px;font-size:10px;color:var(--red)">ยังไม่ผูกรหัสกับคลัง Factory จึงเลือก lot ไม่ได้</div>`;
      } else {
        const lots = bbLotsByF[fcode] || [];
        const missing = !i.pick_lot_id || !lots.some(l => l.id === i.pick_lot_id);
        const opts = lots.map(l => `<option value="${l.id}" ${l.id === i.pick_lot_id ? 'selected' : ''}>${bbEsc(bbLotLabel(l))}</option>`).join('');
        lotRow = `<div style="padding:0 12px 8px;display:flex;align-items:center;gap:6px">
          <span style="font-size:10px;color:${missing ? 'var(--red)' : 'var(--ink4)'};white-space:nowrap">Lot ที่เบิก${missing ? ' *' : ''}</span>
          <select class="fi" ${locked ? 'disabled' : ''} onchange="bbPickLot(${i.id},this.value)" style="padding:3px 6px;font-size:11px;flex:1;${missing ? 'border-color:var(--red)' : ''}">
            <option value="">— เลือก lot —</option>${opts}
          </select></div>`;
      }
    }
    const pickable = canAdd && bbPending(i);
    const nameCell = pickable
      ? `<label style="display:flex;align-items:center;gap:6px;font-size:12px;font-weight:500;cursor:pointer;${bbSkip.has(i.id) ? 'opacity:.5' : ''}"><input type="checkbox" ${bbSkip.has(i.id) ? '' : 'checked'} onchange="bbToggleSkip(${i.id},this.checked)" title="ติ๊กออก = รอของ ยังไม่เบิกรอบนี้"><span>${bbEsc(i.item_name)}${bbSkip.has(i.id) ? ' <span style="font-size:9px;color:var(--ink4)">(รอของ)</span>' : ''}</span></label>`
      : `<div style="font-size:12px;font-weight:500">${bbEsc(i.item_name)}</div>`;
    return `<div style="border-bottom:0.5px solid var(--line)"><div style="display:grid;${grid};padding:8px 12px;align-items:center;gap:4px">
      ${nameCell}
      <input type="number" min="0" value="${i.qty_borrowed ?? 0}" ${editBorrow ? '' : 'readonly'}
        style="${inp}background:${editBorrow ? 'var(--surface)' : 'var(--s2)'}"
        onchange="bbUpdateItem(${i.id},'qty_borrowed',this.value)">
      <input type="number" min="0" value="${i.qty_returned ?? ''}" placeholder="—" ${editReturn ? '' : 'readonly'}
        style="${inp}background:${editReturn ? 'var(--surface)' : 'var(--s2)'}"
        onchange="bbUpdateItem(${i.id},'qty_returned',this.value)">
      <input type="number" min="0" value="${counted ?? ''}" placeholder="—" ${editReturn ? '' : 'readonly'}
        style="${inp}border-color:#4a6b1a;background:${editReturn ? '#f0f5ec' : 'var(--s2)'}"
        onchange="bbUpdateItem(${i.id},'qty_counted',this.value)">
      <div style="text-align:right;font-size:12px;font-weight:600;color:${diffColor}">${diffTxt}</div>
      ${(!locked && !out)
        ? `<button onclick="bbDeleteItem(${i.id})" style="background:none;border:none;cursor:pointer;color:var(--ink4);font-size:13px">✕</button>`
        : '<span></span>'}
    </div>${bbLogHTML(i)}${lotRow}</div>`;
  };
  const rows = bbGroupByCat(items).map(g => catHead(g.cat, g.items.length) + g.items.map(rowHTML).join('')).join('')
    || '<div style="padding:12px;text-align:center;font-size:11px;color:var(--ink4)">ยังไม่มีรายการ</div>';

  const borrowBy = b[sec + '_borrow_by'] || '';
  const returnBy = b[sec + '_return_by'] || '';
  const note     = b[sec + '_note'] || '';
  const fld = 'padding:3px 8px;border:0.5px solid var(--line);border-radius:5px;font-size:11px;background:var(--surface);';

  let actionBtn = '';
  const pend = items.filter(bbPending);
  const sel  = pend.filter(i => !bbSkip.has(i.id));
  const borrowBtn = pend.length
    ? `<button class="btn btn-sm" onclick="bbConfirmBorrow(${b.id},'${sec}')" style="background:#013c58;color:#fff;border-color:#013c58;font-size:11px">ยืนยันเบิก ${sel.length}/${pend.length} รายการ → หัก${cfg.target}</button>`
    : '';
  if (st === 'draft') {
    actionBtn = borrowBtn;
  } else if (st === 'active' || st === 'partial') {
    actionBtn = `<div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">${borrowBtn}<button class="btn btn-sm btn-primary" onclick="bbConfirmReturn(${b.id},'${sec}')" style="font-size:11px">ยืนยันนับจริง → บวก${cfg.target}</button></div>`;
  }

  return `<div style="border:0.5px solid var(--line);border-radius:8px;overflow:hidden">
    <div style="padding:7px 12px;background:var(--s2);border-bottom:0.5px solid var(--line);display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
        <span style="font-size:11px;font-weight:500">${cfg.label}</span>
        <span style="font-size:9px;padding:1px 6px;border-radius:5px;background:var(--surface);border:0.5px solid var(--line);color:var(--ink4)">${cfg.who} · หัก/บวก${cfg.target}</span>
      </div>
      <div style="display:flex;align-items:center;gap:8px">
        <span style="font-size:10px;color:var(--ink4)">${items.length} รายการ</span>
        <button title="พิมพ์ checklist" onclick="bbPrintChecklist(${b.id},'${sec}')" style="background:none;border:0.5px solid var(--line);border-radius:6px;cursor:pointer;color:var(--ink3);font-size:11px;padding:2px 7px"><i class="ti ti-printer"></i> พิมพ์</button>
        <button title="คัดลอกรายการส่งพนักงาน" onclick="bbCopyChecklist(${b.id},'${sec}')" style="background:none;border:0.5px solid var(--line);border-radius:6px;cursor:pointer;color:var(--ink3);font-size:11px;padding:2px 7px"><i class="ti ti-copy"></i> คัดลอก</button>
        <span style="font-size:9px;padding:2px 8px;border-radius:10px;background:${sc.bg};color:${sc.color};border:0.5px solid ${sc.color}">${sc.label}</span>
      </div>
    </div>
    <div style="overflow-x:auto"><div style="min-width:430px">
    <div style="display:grid;${grid};padding:5px 12px;font-size:10px;color:var(--ink4);border-bottom:0.5px solid var(--line)">
      <span>รายการ</span><span style="text-align:right">เบิก</span><span style="text-align:right">คืน</span><span style="text-align:right;color:var(--ink2)">นับจริง</span><span style="text-align:right">ส่วนต่าง</span><span></span>
    </div>
    ${rows}
    </div></div>
    <div style="padding:8px 12px;border-top:0.5px solid var(--line);background:var(--s2);display:flex;flex-direction:column;gap:6px">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        ${canAdd ? `<button onclick="bbAddItemModal(${b.id},'${sec}')" style="font-size:11px;padding:4px 10px;border-radius:7px;border:0.5px dashed var(--line);background:transparent;color:var(--ink3);cursor:pointer">+ เพิ่มรายการ</button>` : ''}
        <div style="display:flex;align-items:center;gap:6px;margin-left:auto;flex-wrap:wrap">
          <span style="font-size:10px;color:var(--ink4);white-space:nowrap">ผู้จัด (เบิก)</span>
          <input style="${fld}width:110px" placeholder="ชื่อผู้จัด" value="${bbEsc(borrowBy)}" ${st === 'draft' ? '' : 'readonly'}
            onchange="bbUpdateMeta(${b.id},'${sec}_borrow_by',this.value)">
          <span style="font-size:10px;color:var(--ink4);white-space:nowrap">ผู้นับ/รับคืน</span>
          <input style="${fld}width:110px" placeholder="ชื่อผู้นับ" value="${bbEsc(returnBy)}" ${(st === 'active' || st === 'partial') ? '' : 'readonly'}
            onchange="bbUpdateMeta(${b.id},'${sec}_return_by',this.value)">
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:6px">
        <span style="font-size:10px;color:var(--ink4);white-space:nowrap">หมายเหตุ</span>
        <input style="${fld}flex:1" placeholder="หมายเหตุ..." value="${bbEsc(note)}" ${st === 'legacy' ? 'readonly' : ''}
          onchange="bbUpdateMeta(${b.id},'${sec}_note',this.value)">
      </div>
      ${actionBtn ? `<div style="display:flex;justify-content:flex-end">${actionBtn}</div>` : ''}
    </div>
  </div>`;
}

function bbSetTab(t) { bbTab = t; bbRender(); }
function bbSetQ(v) { bbQ = v || ''; bbRender(); }

async function bbShowHistory(id) {
  const b = bbBorrows.find(x => x.id === id);
  if (!b) return;
  const dt = d => d ? new Date(d).toLocaleString('th-TH',{day:'2-digit',month:'short',year:'2-digit',hour:'2-digit',minute:'2-digit'}) : '';
  const ev = [{ t:b.created_at, txt:`สร้างใบยืม · ผู้ขอเบิก ${b.borrower_name || '—'}` }];
  ['store','product'].forEach(k => {
    const lb = BB_SECTIONS[k].label;
    if (b[k + '_borrowed_at']) ev.push({ t:b[k + '_borrowed_at'], txt:`เบิก${lb} · ผู้จัด ${b[k + '_borrow_by'] || '—'}` });
    if (b[k + '_returned_at']) ev.push({ t:b[k + '_returned_at'], txt:`นับคืน${lb} เรียบร้อย · ผู้นับ ${b[k + '_return_by'] || '—'}` });
  });
  ev.sort((x, y) => new Date(x.t) - new Date(y.t));

  const itemTable = k => {
    const its = bbItems(b, k);
    if (!its.length) return '';
    const rows = bbGroupByCat(its).map(g => `<tr><td colspan="5" style="background:var(--s2);font-size:10px;font-weight:600;padding:4px 8px">${bbEsc(g.cat)}</td></tr>` + g.items.map(i => {
      const d = (i.qty_counted === null || i.qty_counted === undefined) ? '—' : ((i.qty_borrowed || 0) - i.qty_counted);
      return `<tr><td style="padding:4px 8px">${bbEsc(i.item_name)}</td><td style="text-align:right">${i.qty_borrowed ?? 0}</td><td style="text-align:right">${i.qty_returned ?? '—'}</td><td style="text-align:right">${i.qty_counted ?? '—'}</td><td style="text-align:right;font-weight:600;color:${d > 0 ? 'var(--red)' : 'inherit'}">${d}</td></tr>`;
    }).join('')).join('');
    return `<div style="font-size:11px;font-weight:500;margin:10px 0 4px">${bbEsc(BB_SECTIONS[k].label)}</div>
      <table style="width:100%;border-collapse:collapse;font-size:11px"><thead><tr style="color:var(--ink4);text-align:right"><th style="text-align:left;padding:4px 8px;font-weight:400">รายการ</th><th style="font-weight:400">เบิก</th><th style="font-weight:400">คืน</th><th style="font-weight:400">นับจริง</th><th style="font-weight:400">ส่วนต่าง</th></tr></thead><tbody>${rows}</tbody></table>`;
  };

  const modal = document.createElement('div');
  modal.className = 'modal-wrap show';
  modal.id = 'bb-hist-modal';
  modal.innerHTML = `<div class="modal" style="max-width:560px;width:95%;max-height:90vh;overflow-y:auto">
    <div style="font-size:13px;font-weight:500;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center;gap:8px">
      <span>ประวัติ: ${bbEsc(b.title)}</span>
      <button class="btn btn-sm" onclick="document.getElementById('bb-hist-modal').remove()">ปิด</button>
    </div>
    <div style="font-size:11px;font-weight:500;margin-bottom:4px">ลำดับเหตุการณ์</div>
    ${ev.map(e => `<div style="font-size:11px;padding:3px 0;color:var(--ink3)"><span style="color:var(--ink4);display:inline-block;min-width:120px">${dt(e.t)}</span>${bbEsc(e.txt)}</div>`).join('')}
    ${itemTable('store')}${itemTable('product')}
    <div style="font-size:11px;font-weight:500;margin:12px 0 4px">การเคลื่อนไหวสต็อก Factory (สินค้า)</div>
    <div id="bb-hist-tx" style="font-size:11px;color:var(--ink4)">กำลังโหลด…</div>
  </div>`;
  document.body.appendChild(modal);

  try {
    const [a, c] = await Promise.all([
      sbFactory.from('transactions').select('created_at,item_name,action_type,quantity,lot_id,operator_name').like('note', 'ยืม Booth/Workshop: ' + b.title + '%'),
      sbFactory.from('transactions').select('created_at,item_name,action_type,quantity,lot_id,operator_name').like('note', 'คืน Booth/Workshop: ' + b.title + '%')
    ]);
    const tx = [...(a.data || []), ...(c.data || [])].sort((x, y) => new Date(x.created_at) - new Date(y.created_at));
    const box = document.getElementById('bb-hist-tx');
    if (!box) return;
    box.innerHTML = tx.length
      ? `<table style="width:100%;border-collapse:collapse"><tbody>${tx.map(t => `<tr style="border-bottom:0.5px solid var(--line)"><td style="padding:4px 8px;color:var(--ink4);white-space:nowrap">${dt(t.created_at)}</td><td>${t.action_type === 'withdraw' ? 'เบิก' : 'คืน'}</td><td>${bbEsc(t.item_name)}</td><td style="text-align:right;font-weight:600">${t.action_type === 'withdraw' ? '−' : '+'}${t.quantity}</td><td style="color:var(--ink4)">${t.lot_id ? 'lot ' + t.lot_id : ''}</td></tr>`).join('')}</tbody></table>`
      : 'ยังไม่มีการเคลื่อนไหวสต็อก Factory จากใบนี้';
  } catch (e) {
    const box = document.getElementById('bb-hist-tx');
    if (box) box.textContent = 'โหลดประวัติ Factory ไม่สำเร็จ';
  }
}

function bbRender() {
  const div = document.getElementById('page-booth-borrow');
  if (!div) return;
  const fmt = d => d ? new Date(d).toLocaleDateString('th-TH',{day:'2-digit',month:'short',year:'2-digit'}) : '—';

  const isClosed = b => ['returned','diff'].includes(bbOverallStatus(b));
  const nOpen = bbBorrows.filter(b => !isClosed(b)).length;
  const nHist = bbBorrows.length - nOpen;
  const qq = bbQ.trim().toLowerCase();
  const shown = bbBorrows
    .filter(b => (bbTab === 'history') === isClosed(b))
    .filter(b => !qq || (b.title || '').toLowerCase().includes(qq) || (b.borrower_name || '').toLowerCase().includes(qq));

  const cards = shown.map(b => {
    const o  = bbOverallStatus(b);
    const sc = BB_STATUS[o] || { label:{active:'กำลังยืม',returned:'คืนครบแล้ว',partial:'คืนบางส่วน'}[o] || o, color:'#7a5900', bg:'#fff8e8' };
    const lbl = {active:'กำลังยืม',returned:'คืนครบแล้ว',partial:'คืนบางส่วน',diff:'ปิดยอด (มีส่วนต่าง)'}[o] || sc.label;
    const canDelete = !['store','product'].some(s => ['active','partial'].includes(bbSecStatus(b,s)));
    const open = bbOpen.has(b.id);
    const secLbl = s => (BB_STATUS[bbSecStatus(b, s)] || BB_STATUS.legacy).label;
    return `<div class="card" style="margin-bottom:12px">
      <div onclick="bbToggle(${b.id})" style="cursor:pointer;padding:10px 16px;${open ? 'border-bottom:0.5px solid var(--line);' : ''}background:var(--s2);display:flex;align-items:center;justify-content:space-between;gap:8px">
        <div style="display:flex;align-items:flex-start;gap:8px;min-width:0">
          <i class="ti ti-chevron-${open ? 'down' : 'right'}" style="margin-top:2px;color:var(--ink4)"></i>
          <div>
          <div style="font-size:13px;font-weight:500;display:flex;align-items:center;gap:6px">${bbEsc(b.title)}<button title="แก้ชื่องาน" onclick="event.stopPropagation();bbRenameBorrow(${b.id})" style="background:none;border:none;cursor:pointer;color:var(--ink4);font-size:12px;padding:0"><i class="ti ti-pencil"></i></button></div>
          <div style="font-size:10px;color:var(--ink4);margin-top:2px">ยืม ${fmt(b.borrow_date)} · กำหนดคืน ${fmt(b.return_due)} · โดย ${bbEsc(b.borrower_name || '—')}</div>
          ${open ? '' : `<div style="font-size:10px;color:var(--ink3);margin-top:3px">อุปกรณ์สโตว์: ${secLbl('store')} (${bbItems(b,'store').length}) · สินค้า: ${secLbl('product')} (${bbItems(b,'product').length})</div>`}
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span style="font-size:9px;padding:2px 8px;border-radius:10px;background:${sc.bg};color:${sc.color};border:0.5px solid ${sc.color}">${lbl}</span>
          ${canDelete ? `<button onclick="event.stopPropagation();bbDelete(${b.id})" style="background:none;border:none;cursor:pointer;color:var(--ink4);font-size:12px"><i class="ti ti-trash"></i></button>` : ''}
        </div>
      </div>
      ${open ? `<div style="padding:12px 16px;display:flex;flex-direction:column;gap:10px">
        <div style="display:flex;gap:6px;justify-content:flex-end;flex-wrap:wrap">
          <button onclick="bbShowHistory(${b.id})" class="btn btn-sm"><i class="ti ti-history"></i> ประวัติใบนี้</button>
          <button onclick="bbPrintChecklist(${b.id},'all')" class="btn btn-sm"><i class="ti ti-printer"></i> พิมพ์ checklist ทั้งใบ</button>
          <button onclick="bbCopyChecklist(${b.id},'all')" class="btn btn-sm"><i class="ti ti-copy"></i> คัดลอกทั้งใบ</button>
        </div>
        ${bbSectionHTML(b, 'store')}
        ${bbSectionHTML(b, 'product')}
      </div>` : ''}
    </div>`;
  }).join('') || `<div style="padding:40px;text-align:center;color:var(--ink4)"><i class="ti ti-arrows-exchange" style="font-size:32px;display:block;margin-bottom:8px;opacity:.3"></i>${qq ? 'ไม่พบรายการที่ค้นหา' : (bbTab === 'history' ? 'ยังไม่มีประวัติ (ใบที่คืนครบแล้วจะมาอยู่ที่นี่)' : 'ไม่มีใบยืมที่ค้างอยู่')}</div>`;

  const banner = bbSchemaOk ? '' : `<div style="margin-bottom:12px;padding:10px 14px;border:1px solid var(--red);border-radius:8px;background:#fde8e8;font-size:12px;color:#7a2020">
      ฐานข้อมูลยังไม่ได้อัปเดต กรุณารัน booth_borrow_migration.sql ใน Supabase ก่อน ปุ่มเบิก/นับจริงจึงจะทำงานถูกต้อง</div>`;

  div.innerHTML = `
    <div class="page-header">
      <div><div class="page-title">ยืม-คืน Booth | Workshop</div>
        <div class="page-sub">อุปกรณ์และสินค้าสำหรับงาน บูธ และ Workshop</div></div>
      <button class="btn btn-primary btn-sm" onclick="bbOpenNewForm()">
        <i class="ti ti-plus"></i> สร้างรายการยืม
      </button>
    </div>
    ${banner}
    <div id="bb-new-form"></div>
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">
      <button class="btn btn-sm ${bbTab === 'open' ? 'btn-primary' : ''}" onclick="bbSetTab('open')">กำลังใช้งาน (${nOpen})</button>
      <button class="btn btn-sm ${bbTab === 'history' ? 'btn-primary' : ''}" onclick="bbSetTab('history')"><i class="ti ti-history"></i> ประวัติ (${nHist})</button>
      <input class="fi" id="bb-q" placeholder="ค้นหาชื่องาน / ผู้ขอเบิก…" value="${bbEsc(bbQ)}" onchange="bbSetQ(this.value)" style="flex:1;min-width:160px;max-width:300px;margin-left:auto">
    </div>
    ${cards}`;

  if (bbShowForm) bbRenderNewForm();
}

/* ───────────── สร้างใบยืม / เพิ่มรายการ ───────────── */

function bbOpenNewForm() {
  bbShowForm = true;
  bbRender();
  document.getElementById('bb-new-form')?.scrollIntoView({ behavior:'smooth' });
}

function bbRenderNewForm() {
  const el = document.getElementById('bb-new-form');
  if (!el) return;
  const today = new Date().toISOString().split('T')[0];
  el.innerHTML = `<div class="card" style="margin-bottom:12px;border:1.5px solid var(--acc)">
    <div style="padding:10px 16px;border-bottom:0.5px solid var(--line);background:var(--s2);font-size:13px;font-weight:500">สร้างรายการยืมใหม่</div>
    <div style="padding:14px 16px;display:flex;flex-direction:column;gap:10px">
      <div style="display:flex;flex-direction:column;gap:3px">
        <label style="font-size:10px;color:var(--ink4)">ชื่องาน / Booth / Workshop <span style="color:var(--red)">*</span></label>
        <input class="fi" id="bb-title" placeholder="เช่น งานเกษตรแฟร์ เชียงใหม่ 2569">
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">
        <div style="display:flex;flex-direction:column;gap:3px">
          <label style="font-size:10px;color:var(--ink4)">วันที่ยืม</label>
          <input class="fi" id="bb-date" type="date" value="${today}">
        </div>
        <div style="display:flex;flex-direction:column;gap:3px">
          <label style="font-size:10px;color:var(--ink4)">กำหนดคืน</label>
          <input class="fi" id="bb-due" type="date">
        </div>
        <div style="display:flex;flex-direction:column;gap:3px">
          <label style="font-size:10px;color:var(--ink4)">ผู้ขอเบิก</label>
          <input class="fi" id="bb-borrower" placeholder="ชื่อผู้ขอเบิก">
        </div>
      </div>
    </div>
    <div style="padding:10px 16px;border-top:0.5px solid var(--line);display:flex;gap:8px;justify-content:flex-end;background:var(--s2)">
      <button class="btn btn-sm" onclick="bbShowForm=false;bbRender()">ยกเลิก</button>
      <button class="btn btn-primary btn-sm" onclick="bbSaveNew()"><i class="ti ti-check"></i> สร้าง</button>
    </div>
  </div>`;
}

async function bbSaveNew() {
  const title    = document.getElementById('bb-title')?.value.trim();
  const date     = document.getElementById('bb-date')?.value;
  const due      = document.getElementById('bb-due')?.value;
  const borrower = document.getElementById('bb-borrower')?.value.trim();
  if (!title) { showToast('กรุณาใส่ชื่องาน','err'); return; }
  const { data: created, error } = await sb.from('booth_borrows').insert({
    title, borrow_date: date||null, return_due: due||null,
    borrower_name: borrower||null, status:'active',
    store_status:'draft', product_status:'draft'
  }).select('id').single();
  if (error) { showToast('สร้างไม่สำเร็จ: ' + error.message,'err'); return; }
  showToast(`สร้างรายการ "${title}" แล้ว`);
  if (created?.id) bbOpen.add(created.id);
  bbShowForm = false;
  await bbLoadBorrows();
  bbRender();
}

let bbPickList = [];
let bbPicked = null;

function bbAddItemModal(borrowId, section) {
  const sectionLabel = BB_SECTIONS[section].label;
  bbPickList = masterDB.filter(m => section==='store' ? m.pg==='teahouse' : m.pg==='finish');
  bbPicked = null;
  const modal = document.createElement('div');
  modal.className = 'modal-wrap show';
  modal.id = 'bb-add-modal';
  modal.innerHTML = `<div class="modal" style="max-width:380px;width:95%">
    <div style="font-size:13px;font-weight:500;margin-bottom:12px;padding-bottom:8px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center">
      เพิ่มรายการ ${sectionLabel}
      <button class="btn btn-sm" onclick="document.getElementById('bb-add-modal').remove()">ยกเลิก</button>
    </div>
    <div style="display:flex;flex-direction:column;gap:10px">
      <div style="position:relative">
        <label style="font-size:10px;color:var(--ink4);display:block;margin-bottom:4px">รายการ (พิมพ์เพื่อค้นหา)</label>
        <input class="fi" id="bb-item-q" type="text" autocomplete="off" placeholder="พิมพ์ชื่อหรือรหัสสินค้า…"
               oninput="bbItemSearch()" onfocus="bbItemSearch()">
        <div id="bb-item-pop" style="display:none;position:absolute;left:0;right:0;top:100%;z-index:50;max-height:220px;overflow-y:auto;background:var(--bg,#fff);border:1px solid var(--line);border-radius:8px;box-shadow:0 6px 18px rgba(0,0,0,.15);margin-top:2px"></div>
      </div>
      <label style="display:flex;align-items:flex-start;gap:6px;font-size:11px;color:var(--ink3);cursor:pointer">
        <input type="checkbox" id="bb-item-custom" onchange="bbToggleCustom()" style="margin-top:2px">
        <span>รายการนอกคลัง (พิมพ์ชื่อเอง)<br><span style="font-size:10px;color:var(--ink4)">ใช้บันทึก/เช็คของเท่านั้น ไม่หักและไม่บวกสต็อก</span></span>
      </label>
      <div>
        <label style="font-size:10px;color:var(--ink4);display:block;margin-bottom:4px">จำนวนที่เบิก</label>
        <input class="fi" id="bb-item-qty" type="number" min="1" value="1">
      </div>
    </div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;padding-top:12px;border-top:1px solid var(--line)">
      <button class="btn btn-sm" onclick="document.getElementById('bb-add-modal').remove()">ยกเลิก</button>
      <button class="btn btn-primary btn-sm" onclick="bbAddItem(${borrowId},'${section}')"><i class="ti ti-plus"></i> เพิ่ม</button>
    </div>
  </div>`;
  document.body.appendChild(modal);
  setTimeout(() => document.getElementById('bb-item-q')?.focus(), 50);
}

function bbToggleCustom() {
  const on = document.getElementById('bb-item-custom')?.checked;
  const inp = document.getElementById('bb-item-q');
  const pop = document.getElementById('bb-item-pop');
  if (pop) pop.style.display = 'none';
  bbPicked = null;
  if (inp) { if (!on) inp.value = ''; inp.placeholder = on ? 'พิมพ์ชื่อรายการ เช่น โต๊ะพับ, ป้ายไวนิล…' : 'พิมพ์ชื่อหรือรหัสสินค้า…'; inp.focus(); }
}

function bbUseCustom() {
  const c = document.getElementById('bb-item-custom');
  if (c) c.checked = true;
  document.getElementById('bb-item-pop').style.display = 'none';
  bbPicked = null;
  document.getElementById('bb-item-qty')?.focus();
}

function bbItemSearch() {
  const inp = document.getElementById('bb-item-q');
  const pop = document.getElementById('bb-item-pop');
  if (!inp || !pop) return;
  const cc = document.getElementById('bb-item-custom'); if (cc) cc.checked = false;
  bbPicked = null; // พิมพ์ใหม่ = ต้องเลือกจาก popup อีกครั้ง
  const q = inp.value.trim().toLowerCase();
  const hits = bbPickList.filter(m => !q || (m.name||'').toLowerCase().includes(q) || (m.code||'').toLowerCase().includes(q)).slice(0, 40);
  pop.innerHTML = hits.length
    ? hits.map(m => `<div onmousedown="event.preventDefault();bbItemPick('${bbEsc(m.code)}')" style="padding:8px 10px;font-size:12px;cursor:pointer;border-bottom:0.5px solid var(--line)">${bbEsc(m.name)}<span style="color:var(--ink4);font-size:10px;margin-left:6px">${bbEsc(m.code)}</span></div>`).join('')
    : '<div style="padding:10px;font-size:12px;color:var(--ink4)">ไม่พบรายการในคลัง</div>';
  if (inp.value.trim()) {
    pop.innerHTML += `<div onmousedown="event.preventDefault();bbUseCustom()" style="padding:8px 10px;font-size:12px;cursor:pointer;color:#013c58;font-weight:500;background:var(--s2)">➕ ใช้ "${bbEsc(inp.value.trim())}" เป็นรายการนอกคลัง</div>`;
  }
  pop.style.display = 'block';
}

function bbItemPick(code) {
  const m = bbPickList.find(x => x.code === code);
  if (!m) return;
  bbPicked = m;
  document.getElementById('bb-item-q').value = m.name;
  document.getElementById('bb-item-pop').style.display = 'none';
  document.getElementById('bb-item-qty')?.focus();
}

async function bbAddItem(borrowId, section) {
  const qty  = parseFloat(document.getElementById('bb-item-qty')?.value) || 1;
  const typed = (document.getElementById('bb-item-q')?.value || '').trim();
  const custom = !!document.getElementById('bb-item-custom')?.checked || (!bbPicked && !!typed);
  const code = custom ? BB_CUSTOM : bbPicked?.code;
  const name = custom ? (document.getElementById('bb-item-q')?.value || '').trim() : (bbPicked?.name || '');
  if (custom && !name) { showToast('กรุณาพิมพ์ชื่อรายการ','err'); return; }
  if (!custom && (!name || !code)) { showToast('กรุณาพิมพ์ค้นหาแล้วเลือกรายการจากรายการที่ขึ้น','err'); return; }
  // ถ้ามีรายการเดียวกันในใบนี้แล้ว → รวมจำนวนเข้าแถวเดิม (เก็บวันที่เพิ่มแต่ละครั้งไว้ใน qty_log)
  const b = bbBorrows.find(x => x.id === borrowId);
  const exist = bbItems(b, section).find(x => custom
    ? (bbIsCustom(x) && String(x.item_name).trim().toLowerCase() === name.toLowerCase())
    : x.item_code === code);
  const now = new Date().toISOString();
  let error;
  if (exist) {
    const log = (Array.isArray(exist.qty_log) && exist.qty_log.length ? exist.qty_log
                : [{ at: exist.created_at || null, qty: exist.qty_borrowed || 0 }]).concat([{ at: now, qty: qty }]);
    const total = (exist.qty_borrowed || 0) + qty;
    ({ error } = await sb.from('booth_borrow_items').update({ qty_borrowed: total, qty_log: log }).eq('id', exist.id));
    if (error) ({ error } = await sb.from('booth_borrow_items').update({ qty_borrowed: total }).eq('id', exist.id));   // กรณียังไม่ได้รัน SQL เพิ่มคอลัมน์ qty_log
  } else {
    const row = { borrow_id: borrowId, section, item_code: code, item_name: name, qty_borrowed: qty, qty_returned: null };
    ({ error } = await sb.from('booth_borrow_items').insert({ ...row, qty_log: [{ at: now, qty: qty }] }));
    if (error) ({ error } = await sb.from('booth_borrow_items').insert(row));
  }
  if (error) { showToast('เพิ่มไม่สำเร็จ: ' + error.message,'err'); return; }
  document.getElementById('bb-add-modal')?.remove();
  await bbLoadBorrows();
  bbKeepScroll(bbRender);
}

/* ───────────── แก้ไขตัวเลข / ข้อมูลส่วน ───────────── */

async function bbUpdateItem(itemId, field, value) {
  const item = bbBorrows.flatMap(b => b.booth_borrow_items || []).find(i => i.id === itemId);
  if (!item) return;
  const raw = String(value).trim();
  const num = raw === '' ? null : parseFloat(raw);
  const redraw = () => bbKeepScroll(bbRender);

  if (num !== null && (isNaN(num) || num < 0)) { showToast('ตัวเลขไม่ถูกต้อง','err'); return redraw(); }

  if (field === 'qty_borrowed') {
    if ((item.qty_out_applied || 0) > 0) { showToast('เบิกไปแล้ว แก้จำนวนเบิกไม่ได้','err'); return redraw(); }
    if (num === null) return redraw();
  }
  if (field === 'qty_counted') {
    if (num !== null && num > (item.qty_borrowed || 0)) { showToast('นับจริงมากกว่าที่เบิกไม่ได้','err'); return redraw(); }
    if (num !== null && num < (item.qty_in_applied || 0)) { showToast('บวกสต็อกกลับไปแล้ว ลดยอดนับจริงไม่ได้','err'); return redraw(); }
    if (num === null && (item.qty_in_applied || 0) > 0) { showToast('บวกสต็อกกลับไปแล้ว ล้างยอดนับจริงไม่ได้','err'); return redraw(); }
  }
  if (await bbPersistItem(item, { [field]: num })) redraw();
}

async function bbRenameBorrow(borrowId) {
  const b = bbBorrows.find(x => x.id === borrowId);
  if (!b) return;
  const v = prompt('แก้ชื่องาน', b.title || '');
  if (v === null) return;
  const t = v.trim();
  if (!t) { showToast('ชื่องานต้องไม่ว่าง','err'); return; }
  if (t === b.title) return;
  if (await bbPersistBorrow(b, { title: t })) { showToast('แก้ชื่องานแล้ว'); bbKeepScroll(bbRender); }
}

async function bbUpdateMeta(borrowId, field, value) {
  const b = bbBorrows.find(x => x.id === borrowId);
  if (!b) return;
  await bbPersistBorrow(b, { [field]: value.trim() || null });
}

async function bbDeleteItem(itemId) {
  const item = bbBorrows.flatMap(b => b.booth_borrow_items || []).find(i => i.id === itemId);
  if (!item) return;
  if ((item.qty_out_applied || 0) > 0) { showToast('เบิกสต็อกไปแล้ว ลบรายการไม่ได้','err'); return; }
  if (!confirm('ลบรายการนี้?')) return;
  await sb.from('booth_borrow_items').delete().eq('id', itemId);
  await bbLoadBorrows();
  bbKeepScroll(bbRender);
}

async function bbDelete(borrowId) {
  const b = bbBorrows.find(x => x.id === borrowId);
  if (!b) return;
  if (['store','product'].some(s => ['active','partial'].includes(bbSecStatus(b,s)))) {
    showToast('ยังมีของที่ยืมอยู่ ต้องนับคืนให้เสร็จก่อนจึงลบได้','err'); return;
  }
  if (!confirm('ลบรายการยืมนี้ทั้งหมด?')) return;
  await sb.from('booth_borrows').delete().eq('id', borrowId);
  await bbLoadBorrows();
  bbRender();
}

/* ───────────── ตัว/บวกสต็อก ───────────── */

// รหัสสินค้า Tea House → รหัส Factory
async function bbFactoryMap(items) {
  const { data } = await sb.from('item_factory_map').select('th_code,factory_code')
    .in('th_code', items.map(i => i.item_code));
  const map = {};
  (data || []).forEach(r => { if (r.factory_code) map[r.th_code] = r.factory_code; });
  return map;
}

// ใช้ RPC เดียวกับแอป Factory (ทำใน transaction เดียว บันทึก transaction ให้เอง)
async function bbFactoryAdjust(code, action, qty, lotId, note, who) {
  const { data, error } = await sbFactory.rpc('adjust_stock_with_lot', {
    p_code: code, p_action: action, p_qty: qty, p_lot_id: lotId || null,
    p_lot_sw: null, p_lot_sp: null, p_lot_name: null, p_note: note || null
  });
  if (error) return { ok:false, error:error.message };
  if (!data || data.ok === false) return { ok:false, error:(data && data.error) || 'unknown', available: data && data.available };
  // RPC ปรับเฉพาะสต็อก — ต้องบันทึกประวัติ (transactions) เองให้ขึ้นในหน้าประวัติของ Factory
  try {
    const { data: fItem } = await sbFactory.from('items').select('name,pg').eq('code', code).single();
    const nw = data.new_stock;
    const out = action === 'withdraw';
    await sbFactory.from('transactions').insert({
      item_code: code, item_name: fItem?.name || code, pg: fItem?.pg || 'finish',
      action_type: action, quantity: qty,
      old_stock: nw == null ? null : (out ? nw + qty : nw - qty), new_stock: nw ?? null,
      operator_name: who || 'Tea House', department: 'Tea House',
      note: note || '', via: 'manual', lot_id: lotId || null,
      created_at: new Date().toISOString()
    });
  } catch (e) { console.warn('bb tx log', e); }
  return data;
}

// อุปกรณ์สโตว์: ปรับ stock คลัง Tea House (อ่านค่าล่าสุดจากฐานข้อมูลก่อนเสมอ)
async function bbStoreAdjust(code, delta) {
  const { data: row } = await sb.from('items').select('stock').eq('code', code).single();
  if (!row) return { ok:false, error:'ไม่พบรายการ ' + code };
  const cur = parseFloat(row.stock) || 0;
  const ns  = cur + delta;
  if (ns < 0) return { ok:false, error:`สต็อกไม่พอ (มี ${cur})` };
  const { error } = await sb.from('items').update({ stock: ns, updated_at: new Date().toISOString() }).eq('code', code);
  if (error) return { ok:false, error:error.message };
  const m = masterDB.find(x => x.code === code);
  if (m) m.stock = ns;
  return { ok:true, new_stock: ns };
}

/* ───────────── ยืนยันเบิก (ต่อส่วน) ───────────── */

async function bbConfirmBorrow(borrowId, section) {
  const b = bbBorrows.find(x => x.id === borrowId);
  if (!b || !BB_SECTIONS[section]) return;
  const st = bbSecStatus(b, section);
  if (!['draft','active','partial'].includes(st)) return;
  const by = (b[section + '_borrow_by'] || '').trim();
  if (!by) { showToast('กรุณาใส่ชื่อผู้จัด (เบิก) ก่อน','err'); return; }

  const items = bbItems(b, section).filter(i => bbPending(i) && !bbSkip.has(i.id));
  if (!items.length) { showToast(bbItems(b, section).some(bbPending) ? 'ติ๊กเลือกรายการที่พร้อมเบิกก่อน' : 'ไม่มีรายการที่ต้องเบิกเพิ่ม','err'); return; }
  const cfg = BB_SECTIONS[section];
  const plan = [];   // product: { item, fcode, allocs:[{lot,qty}] } | store: { item, delta }

  if (section === 'store') {
    const lines = [];
    for (const item of items) {
      const delta = (item.qty_borrowed || 0) - (item.qty_out_applied || 0);
      if (bbIsCustom(item)) { plan.push({ item, delta, custom:true }); lines.push(`• ${item.item_name}  ×${delta} (นอกคลัง ไม่หักสต็อก)`); continue; }
      const m = masterDB.find(x => x.code === item.item_code);
      if (!item.item_code || !m) { alert(`ไม่พบรายการ "${item.item_name}" ในคลัง Tea House`); return; }
      const { data: row } = await sb.from('items').select('stock').eq('code', item.item_code).single();
      const cur = parseFloat(row?.stock) || 0;
      if (cur < delta) { alert(`สต็อกไม่พอ: ${item.item_name} มี ${cur} ต้องการ ${delta}`); return; }
      plan.push({ item, delta });
      lines.push(`• ${item.item_name}  −${delta}`);
    }
    if (!confirm(`เบิก${cfg.label} (ผู้จัด: ${by})\nหัก${cfg.target}:\n${lines.join('\n')}\n\nยืนยัน?`)) return;
    for (const p of plan) {
      if (p.custom) { await bbPersistItem(p.item, { qty_out_applied: (p.item.qty_out_applied || 0) + p.delta }); continue; }
      const r = await bbStoreAdjust(p.item.item_code, -p.delta);
      if (!r.ok) { showToast(`${p.item.item_name}: ${r.error}`,'err'); break; }
      await bbPersistItem(p.item, { qty_out_applied: (p.item.qty_out_applied || 0) + p.delta });
    }
  } else {
    const map = await bbFactoryMap(items.filter(i => !bbIsCustom(i)));
    const unmapped = items.filter(i => !bbIsCustom(i) && !map[i.item_code]);
    if (unmapped.length) {
      alert('ยังไม่ได้ผูกรหัสกับคลัง Factory (item_factory_map):\n' + unmapped.map(i => `• ${i.item_name} (${i.item_code})`).join('\n') + '\n\nกรุณาให้ผู้ดูแลเพิ่ม mapping ก่อน');
      return;
    }
    const noLot = items.filter(i => bbNeedsLot(i) && !i.pick_lot_id);
    if (noLot.length) {
      alert('ต้องเลือก lot ที่เบิกก่อนกดยืนยัน:\n' + noLot.map(i => `• ${i.item_name}`).join('\n'));
      return;
    }
    const lines = [];
    for (const item of items) {
      if (bbIsCustom(item)) {
        const d = (item.qty_borrowed || 0) - (item.qty_out_applied || 0);
        plan.push({ item, custom:true, delta:d, allocs:[] });
        lines.push(`• ${item.item_name}  ×${d} (นอกคลัง ไม่หักสต็อก)`);
        continue;
      }
      const fcode = map[item.item_code];
      let need = (item.qty_borrowed || 0) - (item.qty_out_applied || 0);
      if (!bbNeedsLot(item)) {
        // สินค้าที่ไม่ใช้ lot (เช่น กระปุก): หักตามจำนวนจากยอดรวม ไม่ผูก lot
        const rr = await sbFactory.from('items').select('stock').eq('code', fcode).single();
        const cur = parseFloat(rr.data?.stock) || 0;
        if (cur < need) { alert(`สต็อก Factory ไม่พอ: ${item.item_name} (${fcode}) มี ${cur} ต้องการ ${need}`); return; }
        plan.push({ item, fcode, noLot:true, qty:need, allocs:[] });
        lines.push(`• ${item.item_name}  (${fcode})  −${need}`);
        continue;
      }
      let lots;
      if (bbNeedsLot(item)) {
        // หักจาก lot ที่กำหนดเท่านั้น
        const r = await sbFactory.from('lots').select('id,lot_sw,stock,item_code').eq('id', item.pick_lot_id).single();
        const L = r.data;
        if (!L || L.item_code !== fcode) { alert(`ไม่พบ lot ที่เลือกของ ${item.item_name} กรุณาเลือกใหม่`); return; }
        lots = [L];
      } else {
        const r = await sbFactory.from('lots').select('id,lot_sw,stock')
          .eq('item_code', fcode).gt('stock', 0).order('lot_sw', { ascending:true }).order('id', { ascending:true });
        lots = r.data;
      }
      const allocs = [];
      for (const lot of (lots || [])) {
        if (need <= 0) break;
        const q = Math.min(parseFloat(lot.stock) || 0, need);
        if (q > 0) { allocs.push({ lot, qty:q }); need -= q; }
      }
      if (need > 0) { alert(`สต็อก Factory ไม่พอ${bbNeedsLot(item) ? ' ใน lot ที่เลือก' : ''}: ${item.item_name} (${fcode}) ขาดอีก ${need}`); return; }
      plan.push({ item, fcode, allocs });
      lines.push(`• ${item.item_name}  (${fcode})\n    ` + allocs.map(a => `lot ${a.lot.lot_sw || a.lot.id} −${a.qty}`).join(', '));
    }
    if (!confirm(`เบิก${cfg.label} (ผู้จัด: ${by})\nหัก${cfg.target}:\n${lines.join('\n')}\n\nยืนยัน?`)) return;
    const note = `ยืม Booth/Workshop: ${b.title} (ผู้จัด ${by})`;
    outer:
    for (const p of plan) {
      if (p.custom) { await bbPersistItem(p.item, { qty_out_applied: (p.item.qty_out_applied || 0) + p.delta }); continue; }
      if (p.noLot) {
        const r = await bbFactoryAdjust(p.fcode, 'withdraw', p.qty, null, note, by);
        if (!r.ok) { showToast(`${p.item.item_name}: ${r.error}`,'err'); break outer; }
        await bbPersistItem(p.item, { qty_out_applied: (p.item.qty_out_applied || 0) + p.qty });
        continue;
      }
      for (const a of p.allocs) {
        const r = await bbFactoryAdjust(p.fcode, 'withdraw', a.qty, a.lot.id, note, by);
        if (!r.ok) { showToast(`${p.item.name || p.item.item_name}: ${r.error}`,'err'); break outer; }
        const lots = (p.item.out_lots || []).map(x => ({ ...x }));
        const ex = lots.find(x => x.id === a.lot.id);
        if (ex) ex.qty += a.qty; else lots.push({ id:a.lot.id, lot_sw:a.lot.lot_sw, qty:a.qty, back:0, fcode:p.fcode });
        await bbPersistItem(p.item, { out_lots: lots, qty_out_applied: (p.item.qty_out_applied || 0) + a.qty });
      }
    }
  }

  const done = bbItems(b, section).every(i => (i.qty_out_applied || 0) >= (i.qty_borrowed || 0));
  const patch = {};
  if (st === 'draft') patch[section + '_status'] = 'active';
  if (!b[section + '_borrowed_at']) patch[section + '_borrowed_at'] = new Date().toISOString();
  if (Object.keys(patch).length) await bbPersistBorrow(b, patch);
  await bbSyncOverall(b);
  showToast(done ? 'เบิกและหักสต็อกเรียบร้อยค่ะ' : 'เบิกรายการที่เลือกแล้ว ที่เหลือรอของ กดยืนยันเบิกอีกครั้งเมื่อพร้อม');
  await bbLoadBorrows();
  bbKeepScroll(bbRender);
}

/* ───────────── ยืนยันนับจริง / คืน (ต่อส่วน) ───────────── */

async function bbConfirmReturn(borrowId, section) {
  const b = bbBorrows.find(x => x.id === borrowId);
  if (!b || !BB_SECTIONS[section]) return;
  const st = bbSecStatus(b, section);
  if (st !== 'active' && st !== 'partial') return;
  const by = (b[section + '_return_by'] || '').trim();
  if (!by) { showToast('กรุณาใส่ชื่อผู้นับ/รับคืนก่อน','err'); return; }

  const all   = bbItems(b, section).filter(i => (i.qty_out_applied || 0) > 0);
  const items = all.filter(i => i.qty_counted !== null && i.qty_counted !== undefined && i.qty_counted > (i.qty_in_applied || 0));
  if (!items.length) { showToast('กรุณากรอกยอด "นับจริง" ก่อน','err'); return; }
  const cfg = BB_SECTIONS[section];
  const notCounted = all.filter(i => i.qty_counted === null || i.qty_counted === undefined).length;
  const plan = [];
  const lines = [];

  if (section === 'store') {
    for (const item of items) {
      const delta = item.qty_counted - (item.qty_in_applied || 0);
      plan.push({ item, delta, custom: bbIsCustom(item) });
      lines.push(`• ${item.item_name}  +${delta}${bbIsCustom(item) ? ' (นอกคลัง ไม่บวกสต็อก)' : ''}`);
    }
  } else {
    for (const item of items) {
      let need = item.qty_counted - (item.qty_in_applied || 0);
      if (bbIsCustom(item)) { plan.push({ item, custom:true, delta:need, allocs:[] }); lines.push(`• ${item.item_name}  +${need} (นอกคลัง ไม่บวกสต็อก)`); continue; }
      if (!bbNeedsLot(item) && !(item.out_lots || []).length) {
        const fm = await bbFactoryMap([item]);
        const fc = fm[item.item_code];
        if (!fc) { alert(`ไม่พบรหัสคลัง Factory ของ ${item.item_name}`); return; }
        plan.push({ item, fcode: fc, noLot:true, qty:need, allocs:[] });
        lines.push(`• ${item.item_name}  (${fc})  +${need}`);
        continue;
      }
      const allocs = [];
      for (const l of (item.out_lots || [])) {
        const room = (l.qty || 0) - (l.back || 0);
        if (need <= 0) break;
        const q = Math.min(room, need);
        if (q > 0) { allocs.push({ lot:l, qty:q }); need -= q; }
      }
      if (need > 0) { alert(`คืนเข้า lot เดิมไม่ได้: ${item.item_name} (ไม่มีข้อมูล lot ที่เบิกไป)`); return; }
      plan.push({ item, allocs, fcode: (item.out_lots[0] || {}).fcode });
      lines.push(`• ${item.item_name}\n    ` + allocs.map(a => `lot ${a.lot.lot_sw || a.lot.id} +${a.qty}`).join(', '));
    }
  }

  const warn = notCounted ? `\n\n(ยังไม่ได้นับ ${notCounted} รายการ จะค้างสถานะ "นับคืนบางส่วน")` : '';
  if (!confirm(`นับจริง${cfg.label} (ผู้นับ: ${by})\nบวกกลับ${cfg.target}:\n${lines.join('\n')}${warn}\n\nยืนยัน?`)) return;

  if (section === 'store') {
    for (const p of plan) {
      if (p.custom) { await bbPersistItem(p.item, { qty_in_applied: (p.item.qty_in_applied || 0) + p.delta }); continue; }
      const r = await bbStoreAdjust(p.item.item_code, p.delta);
      if (!r.ok) { showToast(`${p.item.item_name}: ${r.error}`,'err'); break; }
      await bbPersistItem(p.item, { qty_in_applied: (p.item.qty_in_applied || 0) + p.delta });
    }
  } else {
    const note = `คืน Booth/Workshop: ${b.title} (ผู้นับ ${by})`;
    outer:
    for (const p of plan) {
      if (p.custom) { await bbPersistItem(p.item, { qty_in_applied: (p.item.qty_in_applied || 0) + p.delta }); continue; }
      if (p.noLot) {
        const r = await bbFactoryAdjust(p.fcode, 'return_good', p.qty, null, note, by);
        if (!r.ok) { showToast(`${p.item.item_name}: ${r.error}`,'err'); break outer; }
        await bbPersistItem(p.item, { qty_in_applied: (p.item.qty_in_applied || 0) + p.qty });
        continue;
      }
      for (const a of p.allocs) {
        const r = await bbFactoryAdjust(a.lot.fcode || p.fcode, 'return_good', a.qty, a.lot.id, note, by);
        if (!r.ok) { showToast(`${p.item.item_name}: ${r.error}`,'err'); break outer; }
        const lots = (p.item.out_lots || []).map(x => ({ ...x }));
        const ex = lots.find(x => x.id === a.lot.id);
        if (ex) ex.back = (ex.back || 0) + a.qty;
        await bbPersistItem(p.item, { out_lots: lots, qty_in_applied: (p.item.qty_in_applied || 0) + a.qty });
      }
    }
  }

  // คำนวณสถานะส่วนนี้ใหม่
  const cur = bbItems(b, section).filter(i => (i.qty_out_applied || 0) > 0);
  const pending = bbItems(b, section).some(i => (i.qty_out_applied || 0) < (i.qty_borrowed || 0));
  const allCounted = cur.every(i => i.qty_counted !== null && i.qty_counted !== undefined && (i.qty_in_applied || 0) >= i.qty_counted);
  let ns = 'partial';
  if (allCounted && !pending) ns = cur.some(i => i.qty_counted < (i.qty_out_applied || 0)) ? 'diff' : 'returned';
  const patch = { [section + '_status']: ns };
  if (ns === 'returned' || ns === 'diff') patch[section + '_returned_at'] = new Date().toISOString();
  await bbPersistBorrow(b, patch);
  await bbSyncOverall(b);
  showToast(ns === 'partial' ? 'บวกสต็อกบางส่วนเรียบร้อยค่ะ' : 'นับจริงและบวกสต็อกเรียบร้อยค่ะ');
  await bbLoadBorrows();
  bbKeepScroll(bbRender);
}

/* ═══════════════════════════════════════════
   SUPPLIERS PAGE — ผู้จำหน่าย (Tea House)
═══════════════════════════════════════════ */

let thSuppliers = [];

async function renderThSuppliersPage() {
  const div = document.getElementById('page-suppliers');
  if (!div) return;
  div.innerHTML = `<div style="padding:24px;text-align:center;color:var(--ink4)"><i class="ti ti-loader" style="font-size:24px"></i></div>`;

  // โหลดจาก purchase_suppliers
  const { data } = await sb.from('purchase_suppliers').select('*').eq('is_active', true).order('name');
  thSuppliers = data || [];

  thRenderSuppliers();
}

function thRenderSuppliers(q='') {
  const div = document.getElementById('page-suppliers');
  if (!div) return;

  const search = q || document.getElementById('th-sup-search')?.value || '';
  const filtered = search
    ? thSuppliers.filter(s => s.name.toLowerCase().includes(search.toLowerCase()))
    : thSuppliers;

  const cards = filtered.map(s => {
    // หารายการที่ assign ซัพพลายเออร์นี้
    const items = masterDB.filter(m => (m.pg === 'teahouse' || m.pg === 'equip_th') && m.supplier_name === s.name && m.is_active !== false);
    return `<div style="background:var(--surface);border-radius:10px;border:0.5px solid var(--line);padding:12px 14px">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:8px">
        <div style="font-size:13px;font-weight:500">${s.name}</div>
        <div style="display:flex;gap:4px">
          <button class="btn btn-sm" onclick="thEditSupplier(${s.id})"><i class="ti ti-pencil"></i></button>
          <button class="btn btn-sm" style="color:#b03030" onclick="thDeleteSupplier(${s.id})"><i class="ti ti-trash"></i></button>
        </div>
      </div>
      <div style="font-size:10px;color:var(--ink4);display:flex;flex-direction:column;gap:2px">
        ${s.phone?`<span><i class="ti ti-phone" style="font-size:10px"></i> ${s.phone}</span>`:''}
        ${s.line_id?`<span><i class="ti ti-brand-line" style="font-size:10px"></i> ${s.line_id}</span>`:''}
        ${s.pay_type?`<span><i class="ti ti-credit-card" style="font-size:10px"></i> ${s.pay_type}${s.bank?' — '+s.bank:''}</span>`:''}
        ${s.acc_num?`<span><i class="ti ti-hash" style="font-size:10px"></i> ${s.acc_num} ${s.acc_name||''}</span>`:''}
        ${s.note?`<span><i class="ti ti-note" style="font-size:10px"></i> ${s.note}</span>`:''}
      </div>
      ${items.length?`<div style="margin-top:8px;padding-top:8px;border-top:0.5px solid var(--line)">
        <div style="font-size:10px;color:var(--ink4);margin-bottom:4px">รายการ (${items.length})</div>
        <div style="display:flex;flex-wrap:wrap;gap:4px">
          ${items.slice(0,5).map(m=>`<span style="font-size:10px;padding:1px 7px;border-radius:8px;background:var(--s2);color:var(--ink4)">${m.name}</span>`).join('')}
          ${items.length>5?`<span style="font-size:10px;color:var(--ink4)">+${items.length-5}</span>`:''}
        </div>
      </div>`:''}
    </div>`;
  }).join('') || `<div style="padding:40px;text-align:center;color:var(--ink4);grid-column:1/-1">
    <i class="ti ti-building-store" style="font-size:32px;display:block;margin-bottom:8px;opacity:.25"></i>
    ยังไม่มีผู้จำหน่าย — กด "+ เพิ่มผู้จำหน่าย" ได้เลยค่ะ</div>`;

  div.innerHTML = `
    <div class="page-header">
      <div><div class="page-title">ผู้จำหน่าย</div>
        <div class="page-sub">${filtered.length} ราย · อ้างอิงจากรายการจัดซื้อ</div></div>
      <button class="btn btn-primary btn-sm" onclick="thOpenAddSupplier()">
        <i class="ti ti-plus"></i> เพิ่มผู้จำหน่าย
      </button>
    </div>
    <div style="margin-bottom:12px">
      <input id="th-sup-search" class="fi" placeholder="ค้นหาชื่อผู้จำหน่าย..."
        style="max-width:320px;font-size:12px" oninput="thRenderSuppliers(this.value)" value="${search}">
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px">${cards}</div>

    <!-- Modal -->
    <div id="th-sup-modal" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:600;align-items:center;justify-content:center">
      <div style="background:var(--surface);border-radius:12px;border:0.5px solid var(--line);padding:20px;width:340px;max-width:95vw">
        <div style="font-size:13px;font-weight:500;margin-bottom:14px" id="th-sup-modal-title">เพิ่มผู้จำหน่าย</div>
        <div style="display:flex;flex-direction:column;gap:10px">
          <div><label style="font-size:11px;color:var(--ink4);display:block;margin-bottom:3px">ชื่อผู้จำหน่าย *</label>
            <input id="th-sup-name" class="fi" placeholder="เช่น Sale Meiji พี่ตี๋"></div>
          <div><label style="font-size:11px;color:var(--ink4);display:block;margin-bottom:3px">เบอร์โทร</label>
            <input id="th-sup-phone" class="fi" placeholder="0812345678"></div>
          <div><label style="font-size:11px;color:var(--ink4);display:block;margin-bottom:3px">Line ID</label>
            <input id="th-sup-line" class="fi" placeholder="@supplier"></div>
          <div><label style="font-size:11px;color:var(--ink4);display:block;margin-bottom:3px">ช่องทางชำระเงิน</label>
            <input id="th-sup-pay" class="fi" placeholder="พร้อมเพย์ / โอนธนาคาร"></div>
          <div><label style="font-size:11px;color:var(--ink4);display:block;margin-bottom:3px">ธนาคาร / เลขบัญชี</label>
            <input id="th-sup-bank" class="fi" placeholder="กสิกร 123-4-56789-0"></div>
          <div><label style="font-size:11px;color:var(--ink4);display:block;margin-bottom:3px">ชื่อบัญชี</label>
            <input id="th-sup-acc-name" class="fi" placeholder="ชื่อเจ้าของบัญชี"></div>
          <div><label style="font-size:11px;color:var(--ink4);display:block;margin-bottom:3px">หมายเหตุ</label>
            <input id="th-sup-note" class="fi" placeholder="หมายเหตุเพิ่มเติม"></div>
        </div>
        <input type="hidden" id="th-sup-id">
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">
          <button class="btn btn-sm" onclick="thCloseSupModal()">ยกเลิก</button>
          <button class="btn btn-sm btn-primary" onclick="thSaveSupplier()"><i class="ti ti-check"></i> บันทึก</button>
        </div>
      </div>
    </div>`;
}

function thOpenAddSupplier() {
  document.getElementById('th-sup-modal-title').textContent = 'เพิ่มผู้จำหน่าย';
  ['th-sup-id','th-sup-name','th-sup-phone','th-sup-line','th-sup-pay','th-sup-bank','th-sup-acc-name','th-sup-note'].forEach(id=>{
    document.getElementById(id).value='';
  });
  document.getElementById('th-sup-modal').style.display = 'flex';
  setTimeout(()=>document.getElementById('th-sup-name').focus(), 100);
}

function thEditSupplier(id) {
  const s = thSuppliers.find(x=>x.id===id);
  if (!s) return;
  document.getElementById('th-sup-modal-title').textContent = 'แก้ไขผู้จำหน่าย';
  document.getElementById('th-sup-id').value = id;
  document.getElementById('th-sup-name').value = s.name||'';
  document.getElementById('th-sup-phone').value = s.phone||'';
  document.getElementById('th-sup-line').value = s.line_id||'';
  document.getElementById('th-sup-pay').value = s.pay_type||'';
  document.getElementById('th-sup-bank').value = s.bank||'';
  document.getElementById('th-sup-acc-name').value = s.acc_name||'';
  document.getElementById('th-sup-note').value = s.note||'';
  document.getElementById('th-sup-modal').style.display = 'flex';
}

function thCloseSupModal() {
  document.getElementById('th-sup-modal').style.display = 'none';
}

async function thSaveSupplier() {
  const id   = document.getElementById('th-sup-id').value;
  const name = document.getElementById('th-sup-name').value.trim();
  if (!name) { showToast('กรุณาใส่ชื่อผู้จำหน่ายค่ะ','err'); return; }
  const fields = {
    name,
    phone:    document.getElementById('th-sup-phone').value.trim()||null,
    line_id:  document.getElementById('th-sup-line').value.trim()||null,
    pay_type: document.getElementById('th-sup-pay').value.trim()||null,
    bank:     document.getElementById('th-sup-bank').value.trim()||null,
    acc_name: document.getElementById('th-sup-acc-name').value.trim()||null,
    note:     document.getElementById('th-sup-note').value.trim()||null,
    is_active: true,
  };
  if (id) {
    await sb.from('purchase_suppliers').update(fields).eq('id', parseInt(id));
    const idx = thSuppliers.findIndex(x=>x.id===parseInt(id));
    if (idx>=0) thSuppliers[idx] = {...thSuppliers[idx],...fields};
    showToast('แก้ไขผู้จำหน่ายแล้วค่ะ');
  } else {
    const { data } = await sb.from('purchase_suppliers').insert(fields).select().single();
    if (data) thSuppliers.push(data);
    showToast(`เพิ่ม "${name}" แล้วค่ะ`);
  }
  thCloseSupModal();
  thRenderSuppliers();
}

async function thDeleteSupplier(id) {
  const s = thSuppliers.find(x=>x.id===id);
  if (!confirm(`ลบ "${s?.name}" ออกจากผู้จำหน่าย?`)) return;
  await sb.from('purchase_suppliers').update({ is_active: false }).eq('id', id);
  thSuppliers = thSuppliers.filter(x=>x.id!==id);
  thRenderSuppliers();
  showToast('ลบผู้จำหน่ายแล้วค่ะ');
}
