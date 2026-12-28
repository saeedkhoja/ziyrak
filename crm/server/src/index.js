import express from 'express';
import bcrypt from 'bcryptjs';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { db, STATUSES, SOLD, FOREIGN_SQL, isForeignPhone, now, tx, addEvent, ensureAdmin, restoreSaleOwners, getSetting, setSetting } from './db.js';
import { buildXlsx, S as XS } from './xlsx.js';
import { normalizeIncoming, registerSiteFields, listSites, updateSite, createSite, getSiteByKey, cleanSiteKey, cleanKey } from './sites.js';
import { normPhone, findByPhone, duplicateGroups, mergeDuplicates, addRepeatRequest } from './duplicates.js';
import { signToken, publicUser, requireAuth, requireAdmin } from './auth.js';
import { vapidPublicKey, saveSubscription, removeSubscription, pushToUser, pushToAdmins, startCallbackScheduler } from './push.js';

ensureAdmin();
restoreSaleOwners();

const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');

const OPEN = ['yangi', 'boglanildi', 'qayta_aloqa'];
const STATUS_LABEL = { yangi: 'Yangi', boglanildi: 'Bog‘lanildi', qayta_aloqa: 'Qayta aloqa', sotildi: 'Sotildi', muvaffaqiyatli: 'Muvaffaqiyatli sotuv', sotib_bolmaydi: 'Sotib bo‘lmaydi' };
const SOLD_SQL = `('sotildi','muvaffaqiyatli')`;
// Sotuv qaysi kunning kassasiga tegishli: yo'lda — sotilgan kuni, yetkazilgan — yetkazilgan kuni (kanban va dashboard uchun bitta qoida)
const SALE_AT = `(CASE l.status WHEN 'muvaffaqiyatli' THEN COALESCE(l.delivered_at, l.sold_at, l.status_at) ELSE COALESCE(l.sold_at, l.status_at) END)`;
// Tanlangan davrda kanbanda ko'rinadigan leadlar. Hisobotlar ham aynan shu shartdan sanaladi — sonlar kanban ustunlari bilan bir xil chiqadi.
const BOARD_SQL = `NOT ${FOREIGN_SQL} AND (
      l.status IN ('yangi','boglanildi')
      OR (l.status = 'qayta_aloqa' AND (l.callback_at IS NULL OR l.callback_at < ?))
      OR (l.status IN ${SOLD_SQL} AND ${SALE_AT} >= ? AND ${SALE_AT} < ?)
      OR (l.status = 'sotib_bolmaydi' AND l.status_at >= ? AND l.status_at < ?)
    )`;
const boardArgs = (from, to) => [to, from, to, from, to];

class HttpError extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const bad = msg => { throw new HttpError(400, msg); };
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// oddiy limit: bir IP dan qisqa vaqtda juda ko'p so'rov
function rateLimit(max, windowMs) {
  const hits = new Map();
  setInterval(() => hits.clear(), windowMs).unref();
  return (req, res, next) => {
    const n = (hits.get(req.ip) || 0) + 1;
    hits.set(req.ip, n);
    if (n > max) return res.status(429).json({ error: 'Juda ko‘p urinish, birozdan keyin qayta urining' });
    next();
  };
}

const cleanName = n => String(n || '').trim().replace(/\s+/g, ' ').slice(0, 80);
const isoOrNull = v => { if (!v) return null; const d = new Date(v); return isNaN(d) ? null : d.toISOString(); };

const cleanFields = f => Object.fromEntries(Object.entries(f && typeof f === 'object' ? f : {}).slice(0, 60)
  .map(([k, v]) => [cleanKey(k), String(v ?? '').trim().slice(0, 1000)]).filter(([k, v]) => k && v));

const LEAD_SELECT = `SELECT l.*, u.name AS operator_name FROM leads l LEFT JOIN users u ON u.id = l.assigned_to`;
const rowToLead = r => r && ({ ...r, meta: JSON.parse(r.meta || '{}'), fields: JSON.parse(r.fields || '{}'), callback_notified: !!r.callback_notified });
const NO_NAME = 'Ismsiz';
// sotuv summasi (so'm): "1 250 000" → 1250000
const parseAmount = v => { const n = Math.round(Number(String(v ?? '').replace(/[\s,'’_]/g, ''))); return Number.isFinite(n) && n > 0 && n < 1e12 ? n : null; };
const fmtSum = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' so‘m';

// Bir raqam — bitta lead: bazada bor raqam qayta qo'shilmaydi
function assertPhoneFree(phone, user, exceptId) {
  const dup = findByPhone(phone, exceptId);
  if (!dup) return;
  // operator boshqa operatorning mijozi haqida ma'lumot ko'rmaydi
  if (user.role !== 'admin' && dup.assigned_to !== user.id) throw new HttpError(409, 'Bu raqam bazada bor');
  throw new HttpError(409, `Bu raqam bazada bor: ${dup.name || NO_NAME} (#${dup.id}), ${STATUS_LABEL[dup.status]}${dup.operator_name ? ', ' + dup.operator_name : ''}`, { lead_id: dup.id });
}

function loadLead(id, user) {
  const lead = db.prepare(`${LEAD_SELECT} WHERE l.id = ?`).get(id);
  if (!lead) throw new HttpError(404, 'Lead topilmadi');
  if (user.role !== 'admin' && lead.assigned_to !== user.id) throw new HttpError(403, 'Bu lead sizga biriktirilmagan');
  // operatorlar faqat +998 raqamlar bilan ishlaydi (yakunlangan sotuvlar bundan mustasno)
  if (user.role !== 'admin' && isForeignPhone(lead.phone) && !SOLD.includes(lead.status)) throw new HttpError(403, 'Boshqa davlat raqami — faqat admin ko‘radi');
  return rowToLead(lead);
}

// Eng kam ochiq leadi bor faol operator
function leastLoadedOperators(onlyIds) {
  let ops = db.prepare(`SELECT u.id, u.name, (SELECT COUNT(*) FROM leads l WHERE l.assigned_to = u.id AND l.status IN ('yangi','boglanildi','qayta_aloqa') AND NOT ${FOREIGN_SQL}) AS load
                        FROM users u WHERE u.role = 'operator' AND u.active = 1 ORDER BY u.id`).all();
  if (onlyIds?.length) ops = ops.filter(o => onlyIds.includes(o.id));
  return ops;
}

// Sotilgan lead sotuvchining hisobida qoladi (oylik shundan hisoblanadi): ommaviy biriktirish va taqsimlash unga tegmaydi.
// Sotuvchini faqat admin lead oynasida ataylab almashtiradi (sales: true).
function assignLeads(ids, operatorId, byUser, { sales = false } = {}) {
  const stamp = now();
  let count = 0;
  for (const id of ids) {
    const l = db.prepare(`SELECT id, status, assigned_to, ${FOREIGN_SQL} AS xorijiy FROM leads l WHERE id = ?`).get(id);
    if (!l || (operatorId && l.xorijiy)) continue; // boshqa davlat raqami operatorga berilmaydi
    if (SOLD.includes(l.status) && l.assigned_to && !sales) continue;
    count++;
    if (l.assigned_to === operatorId) continue;
    db.prepare('UPDATE leads SET assigned_to = ?, assigned_at = ?, updated_at = ? WHERE id = ?')
      .run(operatorId, operatorId ? stamp : null, stamp, id);
    const op = operatorId ? db.prepare('SELECT name FROM users WHERE id = ?').get(operatorId) : null;
    addEvent(id, byUser, 'assigned', { text: op ? op.name : 'Biriktirish olib tashlandi' });
  }
  return count;
}

/* ================= OMMAVIY API: landingdan lead qabul qilish ================= */
const publicCors = (req, res, next) => {
  const allowed = (process.env.ALLOWED_ORIGINS || '*').split(',').map(s => s.trim());
  const origin = req.headers.origin;
  res.set('Access-Control-Allow-Origin', allowed.includes('*') ? '*' : (allowed.includes(origin) ? origin : allowed[0]));
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
};

app.options('/api/public/leads', publicCors);
app.post('/api/public/leads', publicCors, rateLimit(20, 10 * 60_000),
  // landing sendBeacon orqali text/plain yuboradi — har qanday turdagi tanani qabul qilamiz
  express.text({ type: '*/*', limit: '32kb' }),
  wrap(async (req, res) => {
    let body;
    try { body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body; } catch { bad('JSON noto‘g‘ri'); }
    if (!body || typeof body !== 'object') bad('Ma’lumot yo‘q');
    if (body.company || body.fields?.company) return res.json({ ok: true }); // honeypot — bot

    // Har qanday forma: ism va telefon alohida, qolgan maydonlar (yosh, shahar ...) — fields ichida
    const inc = normalizeIncoming(body);
    const phone = normPhone(inc.phone);
    if (!phone) bad('Telefon raqam noto‘g‘ri');
    const name = cleanName(inc.name);
    const meta = inc.meta;
    const source = meta.utm_source || (meta.fbclid ? 'facebook' : meta.gclid ? 'google' : meta.ttclid ? 'tiktok' : meta.brauzer || 'sayt');

    let repeat = false;
    const leadId = tx(() => {
      const stamp = now();
      registerSiteFields(inc.site, Object.keys(inc.fields), inc.labels);
      const existing = findByPhone(phone);
      if (existing) {
        repeat = true;
        addRepeatRequest(existing, { name, fields: inc.fields, site: inc.site, form: inc.form, source });
        return existing.id;
      }
      const r = db.prepare('INSERT INTO leads(public_id, name, phone, site, form, fields, source, meta, created_at, status_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .run(meta.id || null, name, phone, inc.site, inc.form, JSON.stringify(inc.fields), source, JSON.stringify(meta), stamp, stamp, stamp);
      const id = Number(r.lastInsertRowid);
      addEvent(id, null, 'created', { to: 'yangi', text: `${inc.site.toUpperCase()}${inc.form ? ' · ' + inc.form : ''}${meta.qayerdan_bosildi ? ' · ' + meta.qayerdan_bosildi : ''}` });
      if (getSetting('auto_assign', false) && !isForeignPhone(phone)) {
        const ops = leastLoadedOperators();
        if (ops.length) {
          ops.sort((a, b) => a.load - b.load || a.id - b.id);
          assignLeads([id], ops[0].id, null);
        }
      }
      return id;
    });

    // boshqa davlat raqami — operatorga berilmaydi va push yuborilmaydi, alohida ustunda turadi
    if (isForeignPhone(phone)) return res.status(201).json({ ok: true, id: leadId });
    const lead = db.prepare('SELECT assigned_to FROM leads WHERE id = ?').get(leadId);
    const note = { title: `${repeat ? 'Qayta ariza' : 'Yangi lead'} · ${inc.site.toUpperCase()}`, body: `${name || NO_NAME}, ${phone}`, url: `/?lead=${leadId}`, tag: `new-${leadId}` };
    if (lead.assigned_to) pushToUser(lead.assigned_to, note).catch(() => {});
    pushToAdmins(note).catch(() => {});
    res.status(201).json({ ok: true, id: leadId });
  }));

/* ================= Ichki API ================= */
app.use('/api', express.json({ limit: '200kb' }));

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.post('/api/auth/login', rateLimit(30, 10 * 60_000), (req, res) => {
  const { login, password, role } = req.body || {};
  if (!['admin', 'operator'].includes(role)) return res.status(400).json({ error: 'Kirish turini tanlang' });
  const user = db.prepare('SELECT * FROM users WHERE login = ?').get(String(login || '').trim());
  if (!user || user.role !== role || !bcrypt.compareSync(String(password || ''), user.password_hash))
    return res.status(401).json({ error: 'Login, parol yoki kirish turi noto‘g‘ri' });
  if (!user.active) return res.status(403).json({ error: 'Hisobingiz o‘chirilgan, admin bilan bog‘laning' });
  res.json({ token: signToken(user), user: publicUser(user) });
});

app.use('/api', requireAuth);

app.get('/api/me', (req, res) => res.json(publicUser(req.user)));

app.post('/api/me/password', (req, res) => {
  const { old_password, new_password } = req.body || {};
  if (!bcrypt.compareSync(String(old_password || ''), req.user.password_hash)) return res.status(400).json({ error: 'Eski parol noto‘g‘ri' });
  if (String(new_password || '').length < 6) return res.status(400).json({ error: 'Yangi parol kamida 6 belgi bo‘lsin' });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(new_password, 10), req.user.id);
  res.json({ ok: true });
});

/* ---------- Leadlar ---------- */
app.get('/api/leads', (req, res) => {
  const { status, operator, q, from, to, site } = req.query;
  const page = Math.max(1, +req.query.page || 1), limit = Math.min(200, Math.max(1, +req.query.limit || 50));
  const where = [], args = [];
  if (req.user.role !== 'admin') { where.push(`l.assigned_to = ? AND NOT ${FOREIGN_SQL}`); args.push(req.user.id); }
  else if (operator === 'none') where.push('l.assigned_to IS NULL');
  else if (operator) { where.push('l.assigned_to = ?'); args.push(+operator); }
  where.push(status === 'xorijiy' ? FOREIGN_SQL : `NOT ${FOREIGN_SQL}`);
  if (status && STATUSES.includes(status)) { where.push('l.status = ?'); args.push(status); }
  if (site) { where.push('l.site = ?'); args.push(String(site)); }
  if (q) { where.push('(l.name LIKE ? OR l.phone LIKE ? OR l.public_id LIKE ? OR l.fields LIKE ?)'); const s = `%${String(q).trim()}%`; args.push(s, s.replace(/[\s()+-]/g, ''), s, s); }
  if (from) { where.push('l.created_at >= ?'); args.push(isoOrNull(from)); }
  if (to) { where.push('l.created_at < ?'); args.push(isoOrNull(to)); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM leads l ${w}`).get(...args).n;
  const items = db.prepare(`${LEAD_SELECT} ${w} ORDER BY l.created_at DESC LIMIT ? OFFSET ?`).all(...args, limit, (page - 1) * limit).map(rowToLead);
  res.json({ items, total, page, limit });
});

// Kunlik kanban: ochiq leadlar + shu kunga (yoki o'tib ketgan) qayta aloqalar + shu kunning sotuvlari va yopilganlari.
// Sotuvlar kassa kabi: har kunniki o'z kunida qoladi, keyingi kunga o'tmaydi. from/to — bitta kun yoki istalgan davr.
app.get('/api/board', (req, res) => {
  // sana berilmasa — hamma vaqt
  const from = isoOrNull(req.query.from) || '1970-01-01T00:00:00.000Z', to = isoOrNull(req.query.to) || '9999-12-31T00:00:00.000Z';
  const where = [], args = [];
  if (req.user.role !== 'admin') { where.push('l.assigned_to = ?'); args.push(req.user.id); }
  else if (req.query.operator === 'none') where.push('l.assigned_to IS NULL');
  else if (req.query.operator) { where.push('l.assigned_to = ?'); args.push(+req.query.operator); }
  const scope = where.length ? where.join(' AND ') + ' AND ' : '';
  const items = db.prepare(`${LEAD_SELECT} WHERE ${scope} ${BOARD_SQL} ORDER BY l.status_at DESC, l.id DESC`).all(...args, ...boardArgs(from, to)).map(rowToLead);
  const later = db.prepare(`SELECT COUNT(*) AS n FROM leads l WHERE ${scope} NOT ${FOREIGN_SQL} AND l.status = 'qayta_aloqa' AND l.callback_at >= ?`).get(...args, to).n;
  // oldingi kunlarda sotilib, hali yetkazilmaganlar — esdan chiqmasin deb soni va eng eski kuni
  const undelivered = db.prepare(`SELECT COUNT(*) AS count, MIN(${SALE_AT}) AS oldest FROM leads l WHERE ${scope} l.status = 'sotildi' AND ${SALE_AT} < ?`).get(...args, from);
  // boshqa davlat raqamlari: sanadan qat'i nazar hammasi, faqat adminga
  const foreign = req.user.role !== 'admin' ? [] : db.prepare(`${LEAD_SELECT} WHERE ${scope} ${FOREIGN_SQL} ORDER BY l.created_at DESC`).all(...args).map(rowToLead);
  res.json({ items: [...items, ...foreign], later, undelivered });
});

// Admin: takroriy raqamlar ro'yxati va ularni tozalash (/:id dan oldin turishi shart)
app.get('/api/leads/duplicates', requireAdmin, (req, res) => {
  const brief = l => ({ id: l.id, name: l.name, status: l.status, site: l.site, created_at: l.created_at, operator_name: l.operator_name });
  const groups = duplicateGroups();
  res.json({
    groups: groups.map(g => ({ phone: g.phone, keep: brief(g.keep), remove: g.remove.map(brief), sales: g.sales.map(brief) })),
    extra: groups.reduce((n, g) => n + g.remove.length, 0),
  });
});
app.post('/api/leads/duplicates/merge', requireAdmin, (req, res) => {
  if (!Array.isArray(req.body.phones) || !req.body.phones.length) bad('Raqam tanlanmagan');
  res.json(mergeDuplicates(req.body.phones.map(String), req.user.id, STATUS_LABEL));
});

app.get('/api/leads/:id', (req, res) => {
  const lead = loadLead(+req.params.id, req.user);
  const events = db.prepare(`SELECT e.*, u.name AS user_name FROM lead_events e LEFT JOIN users u ON u.id = e.user_id
                             WHERE e.lead_id = ? ORDER BY e.at DESC, e.id DESC`).all(lead.id);
  const duplicates = db.prepare(`${LEAD_SELECT} WHERE l.phone = ? AND l.id != ? ORDER BY l.created_at DESC LIMIT 10`)
    .all(lead.phone, lead.id).map(r => ({ id: r.id, name: r.name, status: r.status, created_at: r.created_at, operator_name: req.user.role === 'admin' ? r.operator_name : undefined }));
  res.json({ lead, events, duplicates });
});

app.post('/api/leads', requireAdmin, (req, res) => {
  const name = cleanName(req.body.name), phone = normPhone(req.body.phone);
  if (!phone) bad('Telefon raqam noto‘g‘ri');
  assertPhoneFree(phone, req.user);
  const site = cleanSiteKey(req.body.site) || 'qolda';
  const fields = cleanFields(req.body.fields);
  const opId = req.body.operator_id ? +req.body.operator_id : null;
  const id = tx(() => {
    const stamp = now();
    registerSiteFields(site, Object.keys(fields));
    const r = db.prepare('INSERT INTO leads(name, phone, site, fields, source, meta, created_at, status_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(name, phone, site, JSON.stringify(fields), cleanName(req.body.source) || 'qo‘lda', JSON.stringify(req.body.note ? { izoh: String(req.body.note).slice(0, 500) } : {}), stamp, stamp, stamp);
    const id = Number(r.lastInsertRowid);
    addEvent(id, req.user.id, 'created', { to: 'yangi', text: 'Qo‘lda qo‘shildi' + (req.body.note ? ': ' + req.body.note : '') });
    if (opId) assignLeads([id], opId, req.user.id);
    return id;
  });
  if (opId && !isForeignPhone(phone)) pushToUser(opId, { title: 'Sizga yangi lead', body: `${name || NO_NAME}, ${phone}`, url: `/?lead=${id}` }).catch(() => {});
  res.status(201).json(loadLead(id, req.user));
});

app.patch('/api/leads/:id', (req, res) => {
  const lead = loadLead(+req.params.id, req.user);
  const name = req.body.name !== undefined ? cleanName(req.body.name) : lead.name;
  const phone = req.body.phone !== undefined ? normPhone(req.body.phone) : lead.phone;
  if (!phone) bad('Telefon raqam noto‘g‘ri');
  if (phone !== lead.phone && req.user.role !== 'admin' && isForeignPhone(phone)) bad('Raqamni +998 00 000 00 00 ko‘rinishida yozing');
  if (phone !== lead.phone) assertPhoneFree(phone, req.user, lead.id);
  const fields = req.body.fields !== undefined ? cleanFields(req.body.fields) : lead.fields;
  db.prepare('UPDATE leads SET name = ?, phone = ?, fields = ?, updated_at = ? WHERE id = ?').run(name, phone, JSON.stringify(fields), now(), lead.id);
  const changes = [];
  if (name !== lead.name) changes.push(`ism: ${lead.name || '—'} → ${name || '—'}`);
  if (phone !== lead.phone) changes.push(`telefon: ${lead.phone} → ${phone}`);
  for (const k of new Set([...Object.keys(lead.fields), ...Object.keys(fields)]))
    if ((lead.fields[k] || '') !== (fields[k] || '')) changes.push(`${k}: ${lead.fields[k] || '—'} → ${fields[k] || '—'}`);
  if (changes.length) addEvent(lead.id, req.user.id, 'comment', { text: 'Ma’lumot o‘zgardi — ' + changes.join('; ') });
  res.json(loadLead(lead.id, req.user));
});

app.delete('/api/leads/:id', requireAdmin, (req, res) => {
  db.prepare('DELETE FROM leads WHERE id = ?').run(+req.params.id);
  res.json({ ok: true });
});

// Holatni o'zgartirish (kanban swipe shu yerga keladi)
app.post('/api/leads/:id/status', (req, res) => {
  const lead = loadLead(+req.params.id, req.user);
  const { status } = req.body;
  const comment = String(req.body.comment || '').trim().slice(0, 1000);
  if (!STATUSES.includes(status)) bad('Holat noto‘g‘ri');
  let callbackAt = null;
  if (status === 'qayta_aloqa') {
    callbackAt = isoOrNull(req.body.callback_at);
    if (!callbackAt) bad('Qayta aloqa vaqtini belgilang');
    if (!comment) bad('Qayta aloqa uchun izoh yozing');
  }
  // Sotildi / Muvaffaqiyatli: summa va buyurtma manzili majburiy (berilmasa — oldingisi qoladi)
  let address = lead.order_address, amount = lead.sale_amount;
  const sold = SOLD.includes(status);
  if (sold) {
    if (req.body.order_address !== undefined) address = String(req.body.order_address || '').trim().slice(0, 500);
    if (req.body.sale_amount !== undefined) amount = parseAmount(req.body.sale_amount);
    if (!amount) bad('Necha so‘mga sotilganini yozing');
    if (!address) bad('Buyurtma manzilini yozing');
  }
  if (status === lead.status && status !== 'qayta_aloqa' && address === lead.order_address && amount === lead.sale_amount) return res.json(lead);
  const stamp = now();
  // sotuv sanasi — sotuvga birinchi o'tganda; yetkazilgan sana — muvaffaqiyatliga o'tganda
  const soldAt = sold ? (SOLD.includes(lead.status) && lead.sold_at ? lead.sold_at : stamp) : lead.sold_at;
  const deliveredAt = status === 'muvaffaqiyatli' ? (lead.status === 'muvaffaqiyatli' && lead.delivered_at ? lead.delivered_at : stamp) : null;
  tx(() => {
    db.prepare(`UPDATE leads SET status = ?, status_at = ?, updated_at = ?, callback_at = ?, callback_note = ?, callback_notified = 0, order_address = ?, sale_amount = ?, sold_at = ?, delivered_at = ? WHERE id = ?`)
      .run(status, status === lead.status ? lead.status_at : stamp, stamp, callbackAt, status === 'qayta_aloqa' ? comment : null, address, amount, soldAt, deliveredAt, lead.id);
    const text = status === 'sotildi' ? `Summa: ${fmtSum(amount)}\nBuyurtma manzili: ${address}${comment ? '\n' + comment : ''}`
      : status === 'muvaffaqiyatli' ? `Yetkazildi, sotuv yakunlandi: ${fmtSum(amount)}\nManzil: ${address}${comment ? '\n' + comment : ''}`
      : comment || null;
    addEvent(lead.id, req.user.id, 'status', { from: lead.status, to: status, text, callbackAt });
  });
  res.json(loadLead(lead.id, req.user));
});

app.post('/api/leads/:id/comments', (req, res) => {
  const lead = loadLead(+req.params.id, req.user);
  const text = String(req.body.text || '').trim().slice(0, 2000);
  if (!text) bad('Izoh bo‘sh');
  addEvent(lead.id, req.user.id, 'comment', { text });
  db.prepare('UPDATE leads SET updated_at = ? WHERE id = ?').run(now(), lead.id);
  res.status(201).json({ ok: true });
});

// Admin: tanlangan leadlarni bitta operatorga biriktirish
app.post('/api/leads/assign', requireAdmin, (req, res) => {
  const ids = (req.body.ids || []).map(Number).filter(Boolean);
  const opId = req.body.operator_id ? +req.body.operator_id : null;
  if (!ids.length) bad('Lead tanlanmagan');
  if (opId) {
    const op = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'operator'").get(opId);
    if (!op) bad('Operator topilmadi');
  }
  const sales = req.body.change_seller === true && ids.length === 1;
  const isSale = db.prepare(`SELECT 1 FROM leads WHERE id = ? AND assigned_to IS NOT NULL AND status IN ${SOLD_SQL}`);
  const skippedSales = sales ? 0 : ids.filter(id => isSale.get(id)).length;
  const count = tx(() => assignLeads(ids, opId, req.user.id, { sales }));
  if (opId && !count && !skippedSales) bad('Boshqa davlat raqami operatorga biriktirilmaydi');
  if (opId && count) pushToUser(opId, { title: 'Sizga yangi leadlar', body: `${count} ta lead biriktirildi`, url: '/' }).catch(() => {});
  res.json({ ok: true, count, skipped_sales: skippedSales });
});

// Admin: leadlarni operatorlarga teng bo'lib berish (eng kam yuklangan operatorga birinchi)
app.post('/api/leads/distribute', requireAdmin, (req, res) => {
  let ids = (req.body.ids || []).map(Number).filter(Boolean);
  if (!ids.length) ids = db.prepare(`SELECT id FROM leads l WHERE assigned_to IS NULL AND status IN ('yangi','boglanildi','qayta_aloqa') AND NOT ${FOREIGN_SQL} ORDER BY created_at`).all().map(r => r.id);
  const local = db.prepare(`SELECT 1 FROM leads l WHERE id = ? AND NOT ${FOREIGN_SQL} AND NOT (l.assigned_to IS NOT NULL AND l.status IN ${SOLD_SQL})`);
  ids = ids.filter(id => local.get(id));
  const ops = leastLoadedOperators((req.body.operator_ids || []).map(Number));
  if (!ops.length) bad('Faol operator yo‘q');
  if (!ids.length) return res.json({ ok: true, result: [] });
  const plan = new Map(ops.map(o => [o.id, []]));
  for (const id of ids) {
    ops.sort((a, b) => a.load - b.load || a.id - b.id);
    plan.get(ops[0].id).push(id); ops[0].load++;
  }
  tx(() => { for (const [opId, list] of plan) assignLeads(list, opId, req.user.id); });
  const result = [];
  for (const [opId, list] of plan) {
    if (!list.length) continue;
    const op = ops.find(o => o.id === opId);
    result.push({ operator_id: opId, name: op.name, count: list.length });
    pushToUser(opId, { title: 'Sizga yangi leadlar', body: `${list.length} ta lead biriktirildi`, url: '/' }).catch(() => {});
  }
  res.json({ ok: true, result });
});

/* ---------- Qayta aloqa eslatmalari ---------- */
app.get('/api/reminders', (req, res) => {
  const items = db.prepare(`SELECT id, name, phone, callback_at, callback_note, callback_notified FROM leads l
                            WHERE NOT ${FOREIGN_SQL} AND assigned_to = ? AND status = 'qayta_aloqa' AND callback_at IS NOT NULL
                            ORDER BY callback_at LIMIT 100`).all(req.user.id);
  res.json({ items, now: now() });
});

/* ---------- Foydalanuvchilar (admin) ---------- */
app.get('/api/users', requireAdmin, (req, res) => {
  const users = db.prepare(`SELECT u.id, u.login, u.name, u.role, u.active, u.created_at,
      (SELECT COUNT(*) FROM leads l WHERE l.assigned_to = u.id AND l.status IN ('yangi','boglanildi','qayta_aloqa') AND NOT ${FOREIGN_SQL}) AS open_leads,
      (SELECT COUNT(*) FROM leads l WHERE l.assigned_to = u.id AND NOT ${FOREIGN_SQL}) AS total_leads,
      (SELECT COUNT(*) FROM leads l WHERE l.assigned_to = u.id AND l.status = 'sotildi') AS plain,
      (SELECT COUNT(*) FROM leads l WHERE l.assigned_to = u.id AND l.status = 'muvaffaqiyatli') AS done,
      (SELECT COALESCE(SUM(sale_amount), 0) FROM leads l WHERE l.assigned_to = u.id AND l.status IN ${SOLD_SQL}) AS revenue
    FROM users u ORDER BY u.role, u.name`).all();
  res.json(users.map(u => ({ ...u, active: !!u.active })));
});

app.post('/api/users', requireAdmin, (req, res) => {
  const login = String(req.body.login || '').trim().toLowerCase();
  const name = cleanName(req.body.name);
  const role = req.body.role === 'admin' ? 'admin' : 'operator';
  const password = String(req.body.password || '');
  if (!/^[a-z0-9._-]{3,32}$/.test(login)) bad('Login 3–32 belgi: lotin harf, raqam, . _ -');
  if (name.length < 2) bad('Ism kiritilmagan');
  if (password.length < 6) bad('Parol kamida 6 belgi bo‘lsin');
  if (db.prepare('SELECT 1 FROM users WHERE login = ?').get(login)) bad('Bu login band');
  const r = db.prepare('INSERT INTO users(login, name, password_hash, role) VALUES (?,?,?,?)').run(login, name, bcrypt.hashSync(password, 10), role);
  res.status(201).json(publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(Number(r.lastInsertRowid))));
});

app.patch('/api/users/:id', requireAdmin, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(+req.params.id);
  if (!u) throw new HttpError(404, 'Topilmadi');
  const name = req.body.name !== undefined ? cleanName(req.body.name) : u.name;
  const active = req.body.active !== undefined ? (req.body.active ? 1 : 0) : u.active;
  if (name.length < 2) bad('Ism kiritilmagan');
  if (u.id === req.user.id && !active) bad('O‘zingizni o‘chira olmaysiz');
  db.prepare('UPDATE users SET name = ?, active = ? WHERE id = ?').run(name, active, u.id);
  if (req.body.password) {
    if (String(req.body.password).length < 6) bad('Parol kamida 6 belgi bo‘lsin');
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(String(req.body.password), 10), u.id);
  }
  // o'chirilgan operatorning ochiq leadlari bo'sh qoladi — admin qayta taqsimlaydi
  if (!active && u.role === 'operator' && req.body.release_leads) {
    const ids = db.prepare("SELECT id FROM leads WHERE assigned_to = ? AND status IN ('yangi','boglanildi','qayta_aloqa')").all(u.id).map(r => r.id);
    tx(() => assignLeads(ids, null, req.user.id));
  }
  res.json(publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(u.id)));
});

/* ---------- Statistika ---------- */
app.get('/api/stats', (req, res) => {
  const from = isoOrNull(req.query.from) || '1970-01-01T00:00:00.000Z';
  const to = isoOrNull(req.query.to) || '9999-12-31T00:00:00.000Z';
  const mine = req.user.role !== 'admin';
  // operator — faqat o'zi; admin — hammasi yoki tanlangan operator
  const opId = mine ? req.user.id : (req.query.operator ? +req.query.operator : null);
  const scope = `AND NOT ${FOREIGN_SQL}` + (opId ? ' AND l.assigned_to = ' + Number(opId) : '');
  const zero = Object.fromEntries(STATUSES.map(s => [s, 0]));
  // holatlar — kanban ustunlari bilan bir xil
  const byStatus = { ...zero };
  for (const r of db.prepare(`SELECT l.status, COUNT(*) AS n FROM leads l WHERE ${BOARD_SQL} ${scope} GROUP BY l.status`).all(...boardArgs(from, to))) byStatus[r.status] = r.n;
  // shu davrda kelgan leadlar va ulardan nechtasi sotuvga aylangani (faqat konversiya uchun)
  const { total, leads_sold } = db.prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(l.status IN ${SOLD_SQL}), 0) AS leads_sold FROM leads l WHERE l.created_at >= ? AND l.created_at < ? ${scope}`).get(from, to);
  // Har bir sotuv faqat bir marta sanaladi: yetkazilgan bo'lsa — yetkazilgan kuni "muvaffaqiyatli", yo'lda bo'lsa — sotilgan kuni "oddiy".
  // Shunda oddiy + muvaffaqiyatli = jami, oylik hisobida sotuv ikki oyga tushmaydi.
  const SALE = `l.status IN ${SOLD_SQL} AND ${SALE_AT} >= ? AND ${SALE_AT} < ?`;
  const SALE_SUMS = `COUNT(*) AS sales, COALESCE(SUM(l.sale_amount), 0) AS revenue, COALESCE(SUM(l.sale_amount IS NULL), 0) AS no_amount,
      COALESCE(SUM(l.status = 'muvaffaqiyatli'), 0) AS done, COALESCE(SUM(CASE WHEN l.status = 'muvaffaqiyatli' THEN l.sale_amount END), 0) AS done_sum,
      COALESCE(SUM(l.status = 'sotildi'), 0) AS plain, COALESCE(SUM(CASE WHEN l.status = 'sotildi' THEN l.sale_amount END), 0) AS plain_sum`;
  const all = db.prepare(`SELECT ${SALE_SUMS} FROM leads l WHERE ${SALE} ${scope}`).get(from, to);
  const sales = { count: all.sales, revenue: all.revenue, no_amount: all.no_amount };
  const delivered = { count: all.done, revenue: all.done_sum };
  const plain = { count: all.plain, revenue: all.plain_sum };
  // operatorlar kesimida — jadval va reyting bitta manbadan
  const salesBy = new Map(db.prepare(`SELECT l.assigned_to AS id, ${SALE_SUMS} FROM leads l WHERE ${SALE} GROUP BY l.assigned_to`).all(from, to).map(({ id, no_amount, ...r }) => [id, r]));
  const salesOf = id => salesBy.get(id) || { sales: 0, revenue: 0, done: 0, done_sum: 0, plain: 0, plain_sum: 0 };
  const deliveredList = db.prepare(`SELECT l.id, l.name, l.phone, l.sale_amount, l.order_address, ${SALE_AT} AS delivered_at, u.name AS operator_name
    FROM leads l LEFT JOIN users u ON u.id = l.assigned_to WHERE ${SALE} AND l.status = 'muvaffaqiyatli' ${scope} ORDER BY delivered_at DESC LIMIT 20`).all(from, to);
  const unassigned = mine ? 0 : db.prepare(`SELECT COUNT(*) AS n FROM leads l WHERE assigned_to IS NULL AND status IN ('yangi','boglanildi','qayta_aloqa') AND NOT ${FOREIGN_SQL}`).get().n;
  const overdue = db.prepare(`SELECT COUNT(*) AS n FROM leads l WHERE status = 'qayta_aloqa' AND callback_at < ? ${scope}`).get(now()).n;

  const boardBy = new Map();
  for (const r of db.prepare(`SELECT l.assigned_to AS id, l.status, COUNT(*) AS n FROM leads l WHERE ${BOARD_SQL} GROUP BY l.assigned_to, l.status`).all(...boardArgs(from, to))) {
    if (!boardBy.has(r.id)) boardBy.set(r.id, { ...zero });
    boardBy.get(r.id)[r.status] = r.n;
  }
  const opStats = db.prepare(`SELECT u.id, u.name, u.active, COUNT(l.id) AS total, COALESCE(SUM(l.status IN ${SOLD_SQL}), 0) AS leads_sold
    FROM users u LEFT JOIN leads l ON l.assigned_to = u.id AND NOT ${FOREIGN_SQL} AND l.created_at >= ? AND l.created_at < ?
    WHERE u.role = 'operator' GROUP BY u.id ORDER BY u.name`).all(from, to)
    .map(o => ({ ...o, ...(boardBy.get(o.id) || zero), ...salesOf(o.id) })).sort((a, b) => b.done - a.done || b.plain - a.plain);
  // sotuvchisi belgilanmagan sotuvlar: hech bir operator kanbanida ko'rinmaydi — admin sotuvchini belgilashi kerak
  const noSeller = opId ? [] : db.prepare(`SELECT l.id, l.name, l.status, l.sale_amount FROM leads l WHERE ${SALE} AND l.assigned_to IS NULL ORDER BY ${SALE_AT} DESC LIMIT 50`).all(from, to);
  // Reyting: hamma operator hammani ko'radi (motivatsiya) — faqat umumiy sonlar, mijoz ma'lumotisiz
  const ranking = opStats.filter(o => o.active).map(o => ({ id: o.id, name: o.name, leads: o.total, leads_sold: o.leads_sold, ...salesOf(o.id) }));
  const operators = opId ? [] : opStats;

  // manba / sayt kesimida: lead va konversiya — shu davrda kelganlar, sotuvlar — kanbandagi kabi
  const breakdown = col => {
    const rows = new Map();
    const row = k => { if (!rows.has(k)) rows.set(k, { key: k, total: 0, leads_sold: 0, lost: 0, done: 0, done_sum: 0, plain: 0, plain_sum: 0 }); return rows.get(k); };
    for (const { k, ...r } of db.prepare(`SELECT COALESCE(${col}, '—') AS k, COUNT(*) AS total, SUM(l.status IN ${SOLD_SQL}) AS leads_sold FROM leads l WHERE l.created_at >= ? AND l.created_at < ? ${scope} GROUP BY k`).all(from, to)) Object.assign(row(k), r);
    for (const { k, done, done_sum, plain, plain_sum } of db.prepare(`SELECT COALESCE(${col}, '—') AS k, ${SALE_SUMS} FROM leads l WHERE ${SALE} ${scope} GROUP BY k`).all(from, to)) Object.assign(row(k), { done, done_sum, plain, plain_sum });
    for (const { k, n } of db.prepare(`SELECT COALESCE(${col}, '—') AS k, COUNT(*) AS n FROM leads l WHERE l.status = 'sotib_bolmaydi' AND l.status_at >= ? AND l.status_at < ? ${scope} GROUP BY k`).all(from, to)) row(k).lost = n;
    return [...rows.values()].sort((a, b) => b.total - a.total || b.done + b.plain - a.done - a.plain);
  };
  let sources = breakdown('l.source');
  if (sources.length > 12) { // qolganlari bitta qatorda — yig'indi to'liq chiqsin
    const rest = sources.slice(11).reduce((a, r) => { for (const k in a) if (k !== 'key') a[k] += r[k]; return a; }, { key: 'Boshqalar', total: 0, leads_sold: 0, lost: 0, done: 0, done_sum: 0, plain: 0, plain_sum: 0 });
    sources = [...sources.slice(0, 11), rest];
  }
  // landing versiyalari bo'yicha (qaysi dizayn yaxshiroq sotadi)
  const siteNames = new Map(db.prepare('SELECT key, name FROM sites').all().map(x => [x.key, x.name]));
  const sites = breakdown('l.site').map(x => ({ ...x, name: siteNames.get(x.key) }));

  // kunlar kesimida (Toshkent vaqti, UTC+5)
  const daily = db.prepare(`SELECT date(created_at, '+5 hours') AS day, COUNT(*) AS total, SUM(status IN ${SOLD_SQL}) AS sold
    FROM leads l WHERE created_at >= ? AND created_at < ? ${scope} GROUP BY day ORDER BY day`).all(from, to);
  const dailySales = db.prepare(`SELECT date(${SALE_AT}, '+5 hours') AS day, ${SALE_SUMS}
    FROM leads l WHERE ${SALE} ${scope} GROUP BY day ORDER BY day`).all(from, to);

  // oxirgi sotuvlar ro'yxati
  const recentSales = db.prepare(`SELECT l.id, l.name, l.phone, l.status, l.sale_amount, ${SALE_AT} AS sale_at, l.site, u.name AS operator_name
    FROM leads l LEFT JOIN users u ON u.id = l.assigned_to WHERE ${SALE} ${scope} ORDER BY sale_at DESC LIMIT 15`).all(from, to);

  res.json({ total, leads_sold, noSeller, byStatus, unassigned, overdue, operators, ranking, sources, sites, daily, sales, dailySales, recentSales, delivered, plain, deliveredList });
});

/* ---------- Faoliyat jurnali (admin hamma jarayonni ko'radi) ---------- */
app.get('/api/events', requireAdmin, (req, res) => {
  const limit = Math.min(200, +req.query.limit || 50);
  const where = [], args = [];
  if (req.query.before) { where.push('e.id < ?'); args.push(+req.query.before); }
  if (req.query.user) { where.push('e.user_id = ?'); args.push(+req.query.user); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const items = db.prepare(`SELECT e.*, u.name AS user_name, l.name AS lead_name, l.phone AS lead_phone
    FROM lead_events e LEFT JOIN users u ON u.id = e.user_id JOIN leads l ON l.id = e.lead_id
    ${w} ORDER BY e.id DESC LIMIT ?`).all(...args, limit);
  res.json({ items });
});

/* ---------- Saytlar (landing versiyalari) va forma maydonlari ---------- */
app.get('/api/sites', (req, res) => res.json(listSites()));
app.post('/api/sites', requireAdmin, (req, res) => {
  try { res.status(201).json(createSite(req.body || {})); } catch (e) { bad(e.message); }
});
app.put('/api/sites/:id', requireAdmin, (req, res) => {
  const s = updateSite(+req.params.id, req.body || {});
  if (!s) throw new HttpError(404, 'Sayt topilmadi');
  res.json(s);
});
app.delete('/api/sites/:id', requireAdmin, (req, res) => {
  const s = db.prepare('SELECT key FROM sites WHERE id = ?').get(+req.params.id);
  if (!s) throw new HttpError(404, 'Sayt topilmadi');
  if (db.prepare('SELECT 1 FROM leads WHERE site = ? LIMIT 1').get(s.key)) bad('Bu saytdan leadlar bor — o‘chirib bo‘lmaydi');
  db.prepare('DELETE FROM sites WHERE id = ?').run(+req.params.id);
  res.json({ ok: true });
});

/* ---------- Excel uchun CSV eksport (dinamik ustunlar bilan) ---------- */
app.get('/api/export/leads', requireAdmin, (req, res) => {
  const where = [], args = [];
  if (req.query.site) { where.push('l.site = ?'); args.push(String(req.query.site)); }
  where.push(req.query.status === 'xorijiy' ? FOREIGN_SQL : `NOT ${FOREIGN_SQL}`);
  if (STATUSES.includes(req.query.status)) { where.push('l.status = ?'); args.push(req.query.status); }
  const rows = db.prepare(`${LEAD_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY l.created_at DESC`).all(...args).map(rowToLead);
  const labelOf = {};
  for (const s of listSites()) for (const f of s.fields) labelOf[f.key] ??= f.label;
  const fieldKeys = [...new Set(rows.flatMap(r => Object.keys(r.fields)))];
  const head = ['ID', 'Sayt', 'Forma', 'Ism', 'Telefon', ...fieldKeys.map(k => labelOf[k] || k), 'Holat', 'Summa (so‘m)', 'Buyurtma manzili', 'Operator', 'Manba', 'Kampaniya', 'Kelgan vaqti', 'Qayta aloqa'];
  const esc = v => { const s = String(v ?? ''); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = [head, ...rows.map(r => [r.id, r.site, r.form, r.name, r.phone, ...fieldKeys.map(k => r.fields[k]), STATUS_LABEL[r.status], SOLD.includes(r.status) ? r.sale_amount : '', r.order_address, r.operator_name, r.source, r.meta.utm_campaign, r.created_at, r.callback_at])];
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="leadlar-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send('\uFEFF' + lines.map(l => l.map(esc).join(';')).join('\n'));
});

/* ---------- Muvaffaqiyatli sotuvlar — kuryerdan pul yig'ish uchun Excel (.xlsx) ---------- */
// admin: hammasi yoki ?operator=; operator: faqat o'ziniki. Sana — yetkazilgan kun bo'yicha.
app.get('/api/export/delivered', (req, res) => {
  const from = isoOrNull(req.query.from), to = isoOrNull(req.query.to);
  const opId = req.user.role !== 'admin' ? req.user.id : (req.query.operator ? +req.query.operator : null);
  const where = ["l.status = 'muvaffaqiyatli'"], args = [];
  if (from) { where.push('l.delivered_at >= ?'); args.push(from); }
  if (to) { where.push('l.delivered_at < ?'); args.push(to); }
  if (opId) { where.push('l.assigned_to = ?'); args.push(opId); }
  const rows = db.prepare(`${LEAD_SELECT} WHERE ${where.join(' AND ')} ORDER BY l.delivered_at, l.id`).all(...args);

  // Toshkent vaqti (UTC+5)
  const tz = iso => { if (!iso) return ''; const d = new Date(new Date(iso).getTime() + 5 * 3600e3); const p = n => String(n).padStart(2, '0');
    return `${p(d.getUTCDate())}.${p(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`; };
  const day = iso => tz(iso).slice(0, 10);
  const lastDay = to ? new Date(new Date(to).getTime() - 1).toISOString() : null;
  const period = from && to ? (day(from) === day(lastDay) ? day(from) : `${day(from)} – ${day(lastDay)}`) : 'barcha vaqt';
  const opName = opId ? db.prepare('SELECT name FROM users WHERE id = ?').get(opId)?.name : null;

  const head = ['№', 'Yetkazilgan vaqt', 'Mijoz', 'Telefon', 'Manzil', 'Summa (so‘m)', 'Operator', 'Sotilgan vaqt', 'Lead ID', 'Kuryer pulni topshirdi'];
  const total = rows.reduce((a, r) => a + (r.sale_amount || 0), 0);
  const first = 4, last = first + rows.length - 1; // ma'lumot qatorlari (1 — sarlavha, 2 — bo'sh, 3 — ustun nomlari)
  const sheet = [
    [{ v: `Muvaffaqiyatli sotuvlar · ${period}${opName ? ' · ' + opName : ''}`, s: XS.title }],
    [],
    head.map(v => ({ v, s: XS.head })),
    ...rows.map((r, i) => [
      { v: i + 1 }, tz(r.delivered_at), r.name || NO_NAME, r.phone, { v: r.order_address || '', s: XS.wrap },
      { v: r.sale_amount || 0, s: XS.money }, r.operator_name || '', tz(r.sold_at), { v: r.id }, '',
    ].map(c => (c && typeof c === 'object' ? c : { v: c ?? '' }))),
    [{ v: '', s: XS.totalLabel }, { v: `Jami: ${rows.length} ta sotuv`, s: XS.totalLabel }, { v: '', s: XS.totalLabel }, { v: '', s: XS.totalLabel }, { v: '', s: XS.totalLabel },
      rows.length ? { f: `SUM(F${first}:F${last})`, v: total, s: XS.totalMoney } : { v: 0, s: XS.totalMoney },
      { v: '', s: XS.totalLabel }, { v: '', s: XS.totalLabel }, { v: '', s: XS.totalLabel }, { v: '', s: XS.totalLabel }],
  ];
  const buf = buildXlsx(sheet, { sheetName: 'Muvaffaqiyatli sotuvlar', widths: [5, 17, 22, 16, 40, 15, 16, 17, 9, 14], freezeRow: 3, merges: ['A1:J1'] });
  const fn = d => d.split('.').reverse().join('-'); // 17.12.2026 → 2026-12-17
  const stamp = from && to ? `${fn(day(from))}_${fn(day(lastDay))}` : fn(day(now()));
  res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.set('Content-Disposition', `attachment; filename="muvaffaqiyatli-sotuvlar-${stamp}.xlsx"`);
  res.send(buf);
});

/* ---------- Sozlamalar ---------- */
app.get('/api/settings', requireAdmin, (req, res) => res.json({ auto_assign: getSetting('auto_assign', false) }));
app.put('/api/settings', requireAdmin, (req, res) => {
  if (req.body.auto_assign !== undefined) setSetting('auto_assign', !!req.body.auto_assign);
  res.json({ auto_assign: getSetting('auto_assign', false) });
});

/* ---------- Push ---------- */
app.get('/api/push/key', (req, res) => res.json({ key: vapidPublicKey }));
app.post('/api/push/subscribe', (req, res) => { saveSubscription(req.user.id, req.body); res.json({ ok: true }); });
app.post('/api/push/unsubscribe', (req, res) => { removeSubscription(req.body.endpoint); res.json({ ok: true }); });
app.post('/api/push/test', wrap(async (req, res) => {
  const n = await pushToUser(req.user.id, { title: 'Ziyrak CRM', body: 'Bildirishnomalar ishlayapti ✅', url: '/' });
  res.json({ ok: true, devices: n });
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'Topilmadi' }));

/* ---------- React ilova (build qilingan) ---------- */
const DIST = join(import.meta.dirname, '..', '..', 'web', 'dist');
if (existsSync(DIST)) {
  app.use(express.static(DIST, { index: false, maxAge: '1h', setHeaders: (res, p) => { if (p.endsWith('sw.js')) res.set('Cache-Control', 'no-cache'); } }));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(join(DIST, 'index.html')));
}

app.use((err, req, res, next) => {
  if (!(err instanceof HttpError)) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Serverda xato', ...err.extra });
});

const PORT = +process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Ziyrak CRM: http://localhost:${PORT}`);
  console.log(`Landing uchun lead API: POST http://localhost:${PORT}/api/public/leads`);
  startCallbackScheduler();
});

export { STATUS_LABEL, OPEN };
