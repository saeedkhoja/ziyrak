// Takroriy telefon raqamlar: bitta raqam — bitta lead
import { db, SOLD, now, tx, addEvent } from './db.js';

export const normPhone = p => {
  let d = String(p || '').replace(/\D/g, '');
  if (d.length === 15 && d.startsWith('998998')) d = d.slice(3); // "+998 " ustiga to'liq raqam qo'yib yuborilgan
  if (d.length === 9) d = '998' + d;
  return d.length >= 9 && d.length <= 15 ? '+' + d : null;
};

// Qaysi lead asosiy bo'lib qoladi: sotuvga eng yaqini → operatori bori → eng eskisi
const RANK = ['muvaffaqiyatli', 'sotildi', 'qayta_aloqa', 'boglanildi', 'yangi', 'sotib_bolmaydi'];
const best = (a, b) => RANK.indexOf(a.status) - RANK.indexOf(b.status)
  || (b.assigned_to ? 1 : 0) - (a.assigned_to ? 1 : 0)
  || a.created_at.localeCompare(b.created_at) || a.id - b.id;

const SELECT = 'SELECT l.*, u.name AS operator_name FROM leads l LEFT JOIN users u ON u.id = l.assigned_to';

export function findByPhone(phone, exceptId = 0) {
  return db.prepare(`${SELECT} WHERE l.phone = ? AND l.id != ?`).all(phone, exceptId).sort(best)[0] || null;
}

/**
 * Tozalash mumkin bo'lgan guruhlar: { phone, keep, remove: [...], sales: [...] }
 * sales — shu raqamdagi boshqa sotuvlar: tushum hisoboti buzilmasligi uchun ular o'chirilmaydi.
 */
export function duplicateGroups() {
  const byPhone = new Map();
  for (const l of db.prepare(SELECT).all()) {
    const phone = normPhone(l.phone) || l.phone;
    byPhone.has(phone) ? byPhone.get(phone).push(l) : byPhone.set(phone, [l]);
  }
  const groups = [];
  for (const [phone, list] of byPhone) {
    if (list.length < 2) continue;
    const [keep, ...rest] = list.sort(best);
    const remove = rest.filter(l => !SOLD.includes(l.status));
    if (remove.length) groups.push({ phone, keep, remove, sales: rest.filter(l => SOLD.includes(l.status)) });
  }
  return groups.sort((a, b) => b.keep.created_at.localeCompare(a.keep.created_at));
}

const fieldsText = f => Object.entries(f).map(([k, v]) => `${k}: ${v}`).join(', ');

// Takrorlarni asosiy leadga birlashtiradi: tarix va izohlar ko'chadi, bo'sh maydonlar to'ldiriladi
export function mergeDuplicates(phones, userId, statusLabel) {
  const only = phones && new Set(phones);
  return tx(() => {
    let groups = 0, removed = 0;
    for (const g of duplicateGroups()) {
      if (only && !only.has(g.phone)) continue;
      let { name, assigned_to, assigned_at } = g.keep;
      let fields = JSON.parse(g.keep.fields || '{}');
      for (const d of g.remove) {
        const df = JSON.parse(d.fields || '{}');
        name ||= d.name;
        if (!assigned_to && d.assigned_to) ({ assigned_to, assigned_at } = d);
        fields = { ...df, ...fields };
        db.prepare('INSERT INTO merged_leads(lead_id, into_id, data, user_id, at) VALUES (?,?,?,?,?)').run(d.id, g.keep.id, JSON.stringify(d), userId, now());
        db.prepare('UPDATE lead_events SET lead_id = ? WHERE lead_id = ?').run(g.keep.id, d.id);
        addEvent(g.keep.id, userId, 'comment', { text: [
          `Takroriy lead #${d.id} shu leadga birlashtirildi`, d.name && `ism: ${d.name}`, `holati: ${statusLabel[d.status]}`,
          d.site && `sayt: ${d.site}`, d.source && `manba: ${d.source}`, d.operator_name && `operator: ${d.operator_name}`,
          d.callback_note && `qayta aloqa izohi: ${d.callback_note}`, fieldsText(df),
        ].filter(Boolean).join('; ') });
        db.prepare('DELETE FROM leads WHERE id = ?').run(d.id);
        removed++;
      }
      db.prepare('UPDATE leads SET phone = ?, name = ?, fields = ?, assigned_to = ?, assigned_at = ?, updated_at = ? WHERE id = ?')
        .run(g.phone, name, JSON.stringify(fields), assigned_to, assigned_at, now(), g.keep.id);
      groups++;
    }
    return { groups, removed };
  });
}

// Bazada bor raqamdan saytda yana ariza keldi: yangi lead ochilmaydi, mavjud lead tarixiga yoziladi
export function addRepeatRequest(lead, { name, fields, site, form, source }) {
  const old = JSON.parse(lead.fields || '{}');
  db.prepare('UPDATE leads SET name = ?, fields = ?, updated_at = ? WHERE id = ?')
    .run(lead.name || name, JSON.stringify({ ...fields, ...old }), now(), lead.id);
  addEvent(lead.id, null, 'comment', { text: [
    `Mijoz qayta ariza qoldirdi — ${site.toUpperCase()}${form ? ' · ' + form : ''}`, name && `ism: ${name}`, source && `manba: ${source}`, fieldsText(fields),
  ].filter(Boolean).join('; ') });
}
