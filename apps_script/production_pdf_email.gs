/**
 * รายการแจ้งผลิต → Google Sheet → PDF → ส่งเข้า LINE (ข้อความสรุป + ลิงก์ PDF) และ/หรืออีเมล ทุกวัน ~08:30
 *
 * วิธีติดตั้ง (ทำครั้งเดียว):
 * 1) เปิด https://script.new  แล้ววางโค้ดทั้งไฟล์นี้ (ลบโค้ดเดิม)
 * 2) Project Settings (รูปเฟือง) > Script properties > เพิ่ม
 *      PROD_KEY    = รหัสลับที่ได้จาก SQL (factory_production_list_api.sql)
 *      LINE_TOKEN  = Channel access token ของ LINE Official Account   (ส่ง LINE)
 *      LINE_TO     = User ID (U...) หรือ Group ID (C...) ผู้รับ         (ส่ง LINE)
 *      RECIPIENTS  = (ไม่บังคับ) อีเมลผู้รับ คั่นด้วยจุลภาค แนบ PDF ไปกับอีเมลด้วย
 *      FOLDER_ID   = (ไม่บังคับ) โฟลเดอร์ Drive ที่เก็บ PDF  ถ้าไม่ใส่จะสร้างโฟลเดอร์ "รายการแจ้งผลิต" ให้เอง
 *    ต้องตั้งอย่างน้อย LINE_TOKEN+LINE_TO หรือ RECIPIENTS อย่างใดอย่างหนึ่ง
 * 3) เลือกฟังก์ชัน testRun แล้วกด Run (ครั้งแรกจะขอสิทธิ์ ให้กดอนุญาต) → ตรวจอีเมล
 * 4) เลือกฟังก์ชัน installTrigger แล้วกด Run → ตั้งเวลาส่งทุกเช้า
 *
 * หมายเหตุ: Google ตั้งเวลา "ประมาณ" 08:30 (คลาดเคลื่อนได้ไม่เกิน ~15 นาที)
 */

const CONFIG = {
  SUPABASE_URL: 'https://rsmcrshvcbtcxvvhdmnk.supabase.co',
  SUPABASE_KEY: 'sb_publishable__RK27ReptMhtMdc8EdA-KQ_K4zfhMwJ',  // publishable key (เปิดเผยได้ อยู่ในแอปอยู่แล้ว)
  TIMEZONE: 'Asia/Bangkok',
  SEND_WHEN_EMPTY: false,   // true = ส่งอีเมลแจ้งว่า "ปกติ" แม้ไม่มีรายการ
  SENDER_NAME: 'Sawanbondin Warehouse',
  // true = ใครมีลิงก์ก็เปิด PDF ได้ (เจ้าหน้าที่เปิดจาก LINE ได้ทันทีโดยไม่ต้องล็อกอิน Google)
  // false = เฉพาะบัญชี Google ที่คุณแชร์ไว้เอง (ปลอดภัยกว่า แต่เจ้าหน้าที่ต้องล็อกอิน Google)
  SHARE_LINK_PUBLIC: true,
  LINE_TOP_OUT: 8,          // แสดงรายการที่หมดสต็อกในข้อความ LINE สูงสุดกี่รายการ
};

const GROUP_LABELS = { raw: 'วัตถุดิบ', matcha: 'ชาบดผงมัตจะ', finish: 'สินค้าสำเร็จรูป' };

function props_() { return PropertiesService.getScriptProperties(); }

function fetchList_() {
  const key = props_().getProperty('PROD_KEY');
  if (!key) throw new Error('ยังไม่ได้ตั้ง Script property: PROD_KEY');
  const res = UrlFetchApp.fetch(CONFIG.SUPABASE_URL + '/rest/v1/rpc/get_production_list', {
    method: 'post',
    contentType: 'application/json',
    headers: { apikey: CONFIG.SUPABASE_KEY },
    payload: JSON.stringify({ p_key: key }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) {
    throw new Error('ดึงข้อมูลไม่สำเร็จ (' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 300));
  }
  return JSON.parse(res.getContentText());
}

const MONTHS_EN = ['January','February','March','April','May','June','July','August','September','October','November','December'];

function longDate_() {
  const d = new Date();
  const day = Utilities.formatDate(d, CONFIG.TIMEZONE, 'dd');
  const mon = parseInt(Utilities.formatDate(d, CONFIG.TIMEZONE, 'M'), 10);
  const yr  = Utilities.formatDate(d, CONFIG.TIMEZONE, 'yyyy');
  return day + ' ' + MONTHS_EN[mon - 1] + ' ' + yr;
}

function buildSheet_(rows, dateStr) {
  const ss = SpreadsheetApp.create('รายการแจ้งผลิต ' + dateStr);
  const sh = ss.getSheets()[0];
  sh.setName('แจ้งผลิต');

  const out = [];   // ค่าที่จะเขียน (6 คอลัมน์)
  const kinds = []; // ชนิดของแต่ละแถว: title / blank / group / head / row
  const push = (arr, kind) => { out.push(arr.concat(Array(6 - arr.length).fill(''))); kinds.push(kind); };

  push(['รายการแจ้งผลิต ' + longDate_()], 'title');
  push([], 'blank');
  ['raw', 'matcha', 'finish'].forEach(pg => {
    const items = rows.filter(r => r.pg === pg);
    if (!items.length) return;
    push([GROUP_LABELS[pg]], 'group');
    push(['#', 'รายการ', 'คงเหลือ', 'Min', 'Max', 'ต้องผลิต'], 'head');
    items.forEach((r, i) => push([i + 1, r.name, r.stock, r.min, r.max, r.need], 'row:' + (r.stock <= 0 ? 'zero' : 'ok')));
    push([], 'blank');
  });

  sh.getRange(1, 1, out.length, 6).setValues(out);
  sh.getDataRange().setFontFamily('Sarabun').setFontSize(14).setFontColor('#000000').setVerticalAlignment('middle');
  sh.setColumnWidth(1, 46); sh.setColumnWidth(2, 400);
  [3, 4, 5, 6].forEach(c => sh.setColumnWidth(c, 100));

  const line = '#d0d0d0', solid = SpreadsheetApp.BorderStyle.SOLID;
  kinds.forEach((k, i) => {
    const r = i + 1, rng = sh.getRange(r, 1, 1, 6);
    if (k === 'title') {
      rng.merge().setHorizontalAlignment('center').setFontSize(24).setFontWeight('bold');
      sh.setRowHeight(r, 48);
    } else if (k === 'group') {
      rng.merge().setHorizontalAlignment('left').setFontSize(16).setFontWeight('bold');
      sh.setRowHeight(r, 30);
    } else if (k === 'head') {
      sh.setRowHeight(r, 28);
      rng.setHorizontalAlignment('center').setFontWeight('bold').setBackground('#eeeeee').setBorder(true, true, true, true, true, true, line, solid);
    } else if (k.indexOf('row:') === 0) {
      sh.setRowHeight(r, 28);
      rng.setBorder(true, true, true, true, true, true, line, solid);
      sh.getRange(r, 1).setHorizontalAlignment('center');
      sh.getRange(r, 2).setHorizontalAlignment('left');
      sh.getRange(r, 3, 1, 4).setHorizontalAlignment('center').setNumberFormat('#,##0.##');
      sh.getRange(r, 3).setFontWeight('bold');
      sh.getRange(r, 6).setFontWeight('bold');
      if (k === 'row:zero') sh.getRange(r, 3).setBackground('#f4cccc').setFontColor('#b00000');   // คงเหลือ 0 = พื้นแดงอ่อน ตัวเลขแดงเข้ม
    }
  });
  SpreadsheetApp.flush();
  return ss;
}

function exportPdf_(ss, fileName) {
  const url = 'https://docs.google.com/spreadsheets/d/' + ss.getId() + '/export?' + [
    'format=pdf', 'size=A4', 'portrait=true', 'fitw=true', 'gridlines=false',
    'sheetnames=false', 'printtitle=false', 'pagenumbers=true',
    'top_margin=0.5', 'bottom_margin=0.5', 'left_margin=0.5', 'right_margin=0.5',
  ].join('&');
  const res = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('สร้าง PDF ไม่สำเร็จ (' + res.getResponseCode() + ')');
  return res.getBlob().setName(fileName + '.pdf');
}

function getFolder_(folderName, propName) {
  const id = props_().getProperty(propName || 'FOLDER_ID');
  if (id) return DriveApp.getFolderById(id);
  const name = folderName || 'รายการแจ้งผลิต';
  const it = DriveApp.getFoldersByName(name);
  return it.hasNext() ? it.next() : DriveApp.createFolder(name);
}

function lineText_(rows, dateStr, link) {
  return 'รายการแจ้งผลิต วันที่ ' + dateStr + '\n' + link;
}

function sendLine_(text) {
  const token = props_().getProperty('LINE_TOKEN'), to = props_().getProperty('LINE_TO');
  const res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
    method: 'post', contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ to: to, messages: [{ type: 'text', text: text }] }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('ส่ง LINE ไม่สำเร็จ (' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 300));
}

function sendProductionReport() {
  const p = props_();
  const dateStr = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'dd/MM/yyyy');
  const fileName = 'รายการแจ้งผลิต ' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const to = (p.getProperty('RECIPIENTS') || '').trim();
  const useLine = !!(p.getProperty('LINE_TOKEN') && p.getProperty('LINE_TO'));
  if (!to && !useLine) throw new Error('ต้องตั้ง LINE_TOKEN + LINE_TO หรือ RECIPIENTS อย่างใดอย่างหนึ่ง');

  const rows = fetchList_();
  if (!rows.length) {
    if (CONFIG.SEND_WHEN_EMPTY) {
      const msg = 'รายการแจ้งผลิต ' + dateStr + ' — สต็อกอยู่ในเกณฑ์ปกติ ไม่มีรายการที่ต้องผลิต';
      if (useLine) sendLine_('✅ ' + msg);
      if (to) GmailApp.sendEmail(to, msg, msg, { name: CONFIG.SENDER_NAME });
    }
    return;
  }

  const ss = buildSheet_(rows, dateStr);
  try {
    const pdf = exportPdf_(ss, fileName);
    const file = getFolder_().createFile(pdf);
    file.setSharing(CONFIG.SHARE_LINK_PUBLIC ? DriveApp.Access.ANYONE_WITH_LINK : DriveApp.Access.PRIVATE, DriveApp.Permission.VIEW);
    const link = file.getUrl();

    if (useLine) sendLine_(lineText_(rows, dateStr, link));
    if (to) {
      const nout = rows.filter(r => r.stock <= 0).length;
      GmailApp.sendEmail(to,
        'รายการแจ้งผลิต ' + dateStr + ' (' + rows.length + ' รายการ, หมด ' + nout + ')',
        'รายการแจ้งผลิตประจำวันที่ ' + dateStr + '\nทั้งหมด ' + rows.length + ' รายการ · หมดสต็อก ' + nout + ' รายการ\nดูรายละเอียดในไฟล์ PDF ที่แนบ\n' + link + '\n\n(ส่งอัตโนมัติจากระบบคลัง Sawanbondin)',
        { attachments: [pdf], name: CONFIG.SENDER_NAME });
    }
  } finally {
    DriveApp.getFileById(ss.getId()).setTrashed(true);   // ลบชีตชั่วคราวทิ้ง (เหลือแต่ PDF)
  }
}

/** ทดสอบส่งทันที */
function testRun() { sendProductionReport(); }

/** ตั้งเวลาส่งทุกวัน ~08:30 (รันครั้งเดียว) */
function installTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'sendProductionReport')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sendProductionReport')
    .timeBased().everyDays(1).atHour(8).nearMinute(30).inTimezone(CONFIG.TIMEZONE).create();
}


/* ═══════════════════════════════════════════════════════════════
 * รายงานยอดคงเหลือสินค้าสำเร็จรูป (ทุกรายการ) → PDF → LINE
 * ต้องรัน sql/factory_stock_report_api.sql ใน Supabase Factory ก่อน (ใช้ PROD_KEY ตัวเดิม)
 * Script properties เพิ่มเติม (ไม่บังคับ): STOCK_FOLDER_ID = โฟลเดอร์ Drive ที่เก็บ PDF รายงานนี้
 * ═══════════════════════════════════════════════════════════════ */

function fetchStock_() {
  const key = props_().getProperty('PROD_KEY');
  if (!key) throw new Error('ยังไม่ได้ตั้ง Script property: PROD_KEY');
  const res = UrlFetchApp.fetch(CONFIG.SUPABASE_URL + '/rest/v1/rpc/get_finished_stock', {
    method: 'post', contentType: 'application/json',
    headers: { apikey: CONFIG.SUPABASE_KEY },
    payload: JSON.stringify({ p_key: key }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) {
    throw new Error('ดึงข้อมูลไม่สำเร็จ (' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 300));
  }
  return JSON.parse(res.getContentText());
}

function buildStockSheet_(rows, dateStr) {
  const ss = SpreadsheetApp.create('ยอดคงเหลือสินค้าสำเร็จรูป ' + dateStr);
  const sh = ss.getSheets()[0];
  sh.setName('คงเหลือ');
  const N = 3;
  const out = [], kinds = [];
  const push = (arr, kind) => { out.push(arr.concat(Array(N - arr.length).fill(''))); kinds.push(kind); };

  push(['ยอดคงเหลือสินค้าสำเร็จรูป ' + longDate_()], 'title');
  push([], 'blank');
  push(['#', 'รายการ', 'คงเหลือ'], 'head');
  let lastSub = null, n = 0;
  rows.forEach(r => {
    if (r.subcat && r.subcat !== lastSub) { push([r.subcat], 'sub'); }   // หัวหมวด เมื่อหมวดเปลี่ยน (ตามลำดับในระบบ)
    lastSub = r.subcat;
    n++;
    push([n, r.name, r.stock], 'row:' + (r.stock <= 0 ? 'zero' : 'ok'));
  });

  sh.getRange(1, 1, out.length, N).setValues(out);
  sh.getDataRange().setFontFamily('Sarabun').setFontSize(14).setFontColor('#000000').setVerticalAlignment('middle');
  sh.setColumnWidth(1, 46); sh.setColumnWidth(2, 460); sh.setColumnWidth(3, 110);

  const line = '#d0d0d0', solid = SpreadsheetApp.BorderStyle.SOLID;
  kinds.forEach((k, i) => {
    const r = i + 1, rng = sh.getRange(r, 1, 1, N);
    if (k === 'title') {
      rng.merge().setHorizontalAlignment('center').setFontSize(22).setFontWeight('bold');
      sh.setRowHeight(r, 48);
    } else if (k === 'head') {
      sh.setRowHeight(r, 28);
      rng.setHorizontalAlignment('center').setFontWeight('bold').setBackground('#eeeeee').setBorder(true, true, true, true, true, true, line, solid);
    } else if (k === 'sub') {
      sh.setRowHeight(r, 26);
      rng.merge().setHorizontalAlignment('left').setFontWeight('bold').setFontSize(13).setBackground('#f6f6f6').setBorder(true, true, true, true, false, false, line, solid);
    } else if (k.indexOf('row:') === 0) {
      sh.setRowHeight(r, 28);
      rng.setBorder(true, true, true, true, true, true, line, solid);
      sh.getRange(r, 1).setHorizontalAlignment('center');
      sh.getRange(r, 2).setHorizontalAlignment('left');
      sh.getRange(r, 3).setHorizontalAlignment('center').setFontWeight('bold').setNumberFormat('#,##0.##');
      if (k === 'row:zero') sh.getRange(r, 3).setBackground('#f4cccc').setFontColor('#b00000');   // 0 = พื้นแดงอ่อน ตัวเลขแดงเข้ม
    }
  });
  SpreadsheetApp.flush();
  return ss;
}

function sendStockReport() {
  const p = props_();
  const dateStr = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'dd/MM/yyyy');
  const fileName = 'ยอดคงเหลือสินค้าสำเร็จรูป ' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const to = (p.getProperty('RECIPIENTS') || '').trim();
  const useLine = !!(p.getProperty('LINE_TOKEN') && p.getProperty('LINE_TO'));
  if (!to && !useLine) throw new Error('ต้องตั้ง LINE_TOKEN + LINE_TO หรือ RECIPIENTS อย่างใดอย่างหนึ่ง');

  const rows = fetchStock_();
  if (!rows.length) return;

  const ss = buildStockSheet_(rows, dateStr);
  try {
    const pdf = exportPdf_(ss, fileName);
    const file = getFolder_('ยอดคงเหลือสินค้าสำเร็จรูป', 'STOCK_FOLDER_ID').createFile(pdf);
    file.setSharing(CONFIG.SHARE_LINK_PUBLIC ? DriveApp.Access.ANYONE_WITH_LINK : DriveApp.Access.PRIVATE, DriveApp.Permission.VIEW);
    const link = file.getUrl();
    if (useLine) sendLine_('ยอดคงเหลือสินค้าสำเร็จรูป วันที่ ' + dateStr + '\n' + link);
    if (to) {
      GmailApp.sendEmail(to, 'ยอดคงเหลือสินค้าสำเร็จรูป ' + dateStr,
        'ยอดคงเหลือสินค้าสำเร็จรูปประจำวันที่ ' + dateStr + ' (' + rows.length + ' รายการ)\n' + link + '\n\n(ส่งอัตโนมัติจากระบบคลัง Sawanbondin)',
        { attachments: [pdf], name: CONFIG.SENDER_NAME });
    }
  } finally {
    DriveApp.getFileById(ss.getId()).setTrashed(true);
  }
}

/** ทดสอบส่งรายงานคงเหลือทันที */
function testStockRun() { sendStockReport(); }

/** ตั้งเวลาส่งทุกวัน ~08:40 (รันครั้งเดียว) เปลี่ยนชั่วโมง/นาทีได้ตามต้องการ */
function installStockTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'sendStockReport')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sendStockReport')
    .timeBased().everyDays(1).atHour(8).nearMinute(40).inTimezone(CONFIG.TIMEZONE).create();
}
