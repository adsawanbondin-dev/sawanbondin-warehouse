/**
 * รายการแจ้งผลิต → Google Sheet → PDF → ส่งอีเมลหาเจ้าหน้าที่ อัตโนมัติ ทุกวัน ~08:30
 *
 * วิธีติดตั้ง (ทำครั้งเดียว):
 * 1) เปิด https://script.new  แล้ววางโค้ดทั้งไฟล์นี้ (ลบโค้ดเดิม)
 * 2) Project Settings (รูปเฟือง) > Script properties > เพิ่ม
 *      PROD_KEY    = รหัสลับที่ได้จาก SQL (factory_production_list_api.sql)
 *      RECIPIENTS  = อีเมลผู้รับ คั่นด้วยจุลภาค เช่น a@gmail.com,b@gmail.com
 *      FOLDER_ID   = (ไม่บังคับ) รหัสโฟลเดอร์ Google Drive ที่จะเก็บไฟล์ PDF ย้อนหลัง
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

function buildSheet_(rows, dateStr) {
  const ss = SpreadsheetApp.create('รายการแจ้งผลิต ' + dateStr);
  const sh = ss.getSheets()[0];
  sh.setName('แจ้งผลิต');
  const nout = rows.filter(r => r.stock <= 0).length;

  const out = [];       // ค่าทั้งหมดที่จะเขียน (6 คอลัมน์)
  const fmt = [];       // { row, type }
  const push = (arr, type) => { out.push(arr.concat(Array(6 - arr.length).fill(''))); fmt.push(type || ''); };

  push(['รายการแจ้งผลิต ' + dateStr], 'title');
  push([rows.length + ' รายการ · หมดสต็อก ' + nout + ' รายการ'], 'sub');
  push([]);
  ['raw', 'matcha', 'finish'].forEach(pg => {
    const items = rows.filter(r => r.pg === pg);
    if (!items.length) return;
    push([GROUP_LABELS[pg] + '  (' + items.length + ' รายการ)'], 'group');
    push(['#', 'รายการ', 'คงเหลือ', 'Min', 'Max', 'ต้องผลิต'], 'head');
    items.forEach((r, i) => push([i + 1, r.name, r.stock, r.min, r.max, r.need], r.stock <= 0 ? 'out' : 'row'));
    push([]);
  });

  sh.getRange(1, 1, out.length, 6).setValues(out);
  sh.getDataRange().setFontFamily('Sarabun').setFontSize(11).setVerticalAlignment('middle');
  sh.setColumnWidth(1, 36); sh.setColumnWidth(2, 330);
  [3, 4, 5, 6].forEach(c => sh.setColumnWidth(c, 78));

  fmt.forEach((t, i) => {
    const r = i + 1, rng = sh.getRange(r, 1, 1, 6);
    if (t === 'title') { sh.getRange(r, 1).setFontSize(16).setFontWeight('bold'); }
    if (t === 'sub')   { sh.getRange(r, 1).setFontColor('#666666'); }
    if (t === 'group') { rng.merge().setBackground('#e8efe8').setFontWeight('bold'); }
    if (t === 'head')  { rng.setBackground('#f1f1f1').setFontWeight('bold').setBorder(true, true, true, true, true, true, '#999999', SpreadsheetApp.BorderStyle.SOLID); sh.getRange(r, 3, 1, 4).setHorizontalAlignment('right'); }
    if (t === 'row' || t === 'out') {
      rng.setBorder(true, true, true, true, true, true, '#cccccc', SpreadsheetApp.BorderStyle.SOLID);
      sh.getRange(r, 1).setHorizontalAlignment('center');
      sh.getRange(r, 3, 1, 4).setHorizontalAlignment('right').setNumberFormat('#,##0.##');
      sh.getRange(r, 6).setFontWeight('bold');
      if (t === 'out') sh.getRange(r, 3).setFontColor('#c0392b').setFontWeight('bold');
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

function sendProductionReport() {
  const dateStr = Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'dd/MM/yyyy');
  const fileName = 'รายการแจ้งผลิต ' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const to = (props_().getProperty('RECIPIENTS') || '').trim();
  if (!to) throw new Error('ยังไม่ได้ตั้ง Script property: RECIPIENTS');

  const rows = fetchList_();
  if (!rows.length) {
    if (CONFIG.SEND_WHEN_EMPTY) {
      GmailApp.sendEmail(to, 'รายการแจ้งผลิต ' + dateStr + ' — สต็อกปกติ', 'วันนี้ไม่มีรายการที่ต้องแจ้งผลิต', { name: CONFIG.SENDER_NAME });
    }
    return;
  }

  const ss = buildSheet_(rows, dateStr);
  try {
    const pdf = exportPdf_(ss, fileName);
    const folderId = props_().getProperty('FOLDER_ID');
    if (folderId) DriveApp.getFolderById(folderId).createFile(pdf);
    const nout = rows.filter(r => r.stock <= 0).length;
    GmailApp.sendEmail(to,
      'รายการแจ้งผลิต ' + dateStr + ' (' + rows.length + ' รายการ, หมด ' + nout + ')',
      'รายการแจ้งผลิตประจำวันที่ ' + dateStr + '\nทั้งหมด ' + rows.length + ' รายการ · หมดสต็อก ' + nout + ' รายการ\nดูรายละเอียดในไฟล์ PDF ที่แนบ\n\n(ส่งอัตโนมัติจากระบบคลัง Sawanbondin)',
      { attachments: [pdf], name: CONFIG.SENDER_NAME });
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
