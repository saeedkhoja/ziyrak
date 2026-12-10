/**
 * ZIYRAK — leadlarni Google Sheets'ga yozish va Telegram'ga yuborish.
 * O'rnatish tartibi SOZLASH.md faylida.
 *
 * Telegram kerak bo'lmasa, TG_TOKEN va TG_CHAT_ID ni bo'sh qoldiring.
 * Bu kod Google serverida ishlaydi — token saytda ko'rinmaydi.
 */
const SHEET_NAME = 'Leadlar';
const TG_TOKEN   = '';   // masalan: '123456789:AA...'  (@BotFather dan)
const TG_CHAT_ID = '';   // masalan: '-1001234567890'   (guruh yoki kanal ID)

const COLUMNS = [
  ['id','Lead ID'], ['vaqt','Vaqt'], ['turi','Turi'],
  ['ism','Ism'], ['telefon','Telefon'], ['telefon2','Qo‘shimcha raqam'], ['telegram','Telegram'],
  ['paket','Paket'], ['narx','Narx'], ['soni','Soni'], ['jami','Jami'],
  ['viloyat','Viloyat'], ['tuman','Tuman/shahar'], ['manzil','Manzil'],
  ['bola_yoshi','Bola yoshi'], ['qulay_vaqt','Qulay vaqt'], ['tolov','To‘lov usuli'],
  ['promokod','Promokod'], ['izoh','Izoh'],
  ['utm_source','utm_source'], ['utm_medium','utm_medium'], ['utm_campaign','utm_campaign'],
  ['utm_content','utm_content'], ['utm_term','utm_term'],
  ['fbclid','fbclid'], ['gclid','gclid'], ['ttclid','ttclid'], ['yclid','yclid'],
  ['referrer','Qayerdan kelgan'], ['landing','Birinchi sahifa'], ['first_visit','Birinchi tashrif'],
  ['sahifa','Sahifa'], ['qayerdan_bosildi','Qaysi tugma'], ['saytda_soniya','Saytda (soniya)'],
  ['qurilma','Qurilma'], ['ekran','Ekran'], ['til','Til'], ['brauzer','Brauzer'],
  ['holat','Holat']
];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const d = JSON.parse(e.postData.contents || '{}');
    if (!d.telefon) return json({ ok: false, error: 'telefon yo‘q' });
    d.holat = d.holat || 'Yangi';

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
    if (sh.getLastRow() === 0) {
      sh.appendRow(COLUMNS.map(c => c[1]));
      sh.getRange(1, 1, 1, COLUMNS.length).setFontWeight('bold').setBackground('#1B2F52').setFontColor('#ffffff');
      sh.setFrozenRows(1);
    }
    // Telefon raqam formula bo'lib qolmasligi uchun matn sifatida yoziladi
    sh.appendRow(COLUMNS.map(c => {
      const v = d[c[0]];
      return (v === undefined || v === null) ? '' : (typeof v === 'string' && /^[+=]/.test(v) ? "'" + v : v);
    }));

    if (TG_TOKEN && TG_CHAT_ID) sendTelegram(d);
    return json({ ok: true, id: d.id });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function sendTelegram(d) {
  const line = (label, v) => (v ? `<b>${label}:</b> ${esc(v)}\n` : '');
  const sum = d.jami ? Number(d.jami).toLocaleString('ru-RU') + ' so‘m' : '';
  const text =
    `🆕 <b>${esc(d.turi || 'Lead')}</b> · ${esc(d.id || '')}\n\n` +
    line('Ism', d.ism) + line('Telefon', d.telefon) + line('Qo‘shimcha', d.telefon2) + line('Telegram', d.telegram) +
    line('Paket', d.paket ? `${d.paket} × ${d.soni || 1}` : '') + line('Jami', sum) +
    line('Manzil', [d.viloyat, d.tuman, d.manzil].filter(Boolean).join(', ')) +
    line('Bola yoshi', d.bola_yoshi) + line('Qulay vaqt', d.qulay_vaqt) + line('To‘lov', d.tolov) +
    line('Promokod', d.promokod) + line('Izoh', d.izoh) +
    line('Manba', [d.utm_source, d.utm_campaign].filter(Boolean).join(' / ') || d.referrer) +
    line('Qurilma', d.qurilma);
  UrlFetchApp.fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
    method: 'post',
    payload: { chat_id: TG_CHAT_ID, text: text, parse_mode: 'HTML' },
    muteHttpExceptions: true
  });
}

function doGet() { return json({ ok: true, info: 'Ziyrak lead qabul qiluvchi ishlayapti' }); }
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/** Tekshirish uchun: Apps Script muharririda shu funksiyani tanlab "Run" bosing. */
function testLead() {
  doPost({ postData: { contents: JSON.stringify({
    id: 'ZR-TEST', vaqt: new Date().toLocaleString('ru-RU'), turi: 'Buyurtma',
    ism: 'Test', telefon: '+998901234567', paket: 'Quruq tun to‘plami', narx: 549000, soni: 1, jami: 549000,
    viloyat: 'Toshkent shahri', tuman: 'Chilonzor', manzil: 'Test manzil'
  }) } });
}
