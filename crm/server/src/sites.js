// Saytlar (landing versiyalari) va dinamik forma maydonlari
import { db, FOREIGN_SQL } from './db.js';

// Ism va telefon uchun formalarda uchraydigan nomlar
const NAME_KEYS = ['name', 'ism', 'ism_familiya', 'fio', 'full_name', 'fullname', 'first_name'];
const PHONE_KEYS = ['phone', 'telefon', 'tel', 'phone_number', 'telefon_raqam', 'mobile'];
// Eski (yassi) formatda keladigan texnik maydonlar — forma javobi emas
const TECH_KEYS = new Set(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid', 'ttclid', 'yclid',
  'first_visit', 'landing', 'referrer', 'id', 'vaqt', 'turi', 'paket', 'narx', 'soni', 'jami', 'sahifa', 'qayerdan_bosildi',
  'saytda_soniya', 'qurilma', 'ekran', 'til', 'brauzer', 'page', 'url', 'user_agent', 'company']);

export const cleanKey = k => String(k || '').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
export const cleanSiteKey = k => String(k || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const cleanVal = v => (Array.isArray(v) ? v.join(', ') : v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)).trim().slice(0, 1000);
const humanize = k => { const s = k.replace(/[_-]+/g, ' ').trim(); return s.charAt(0).toUpperCase() + s.slice(1); };

/**
 * Landingdan kelgan har qanday tanani bir xil ko'rinishga keltiradi:
 * { site, form, name, phone, fields, labels, meta }
 * Yangi format: { site, form, fields: {...}, labels: {...}, meta: {...} }
 * Eski format: hamma narsa bitta yassi obyektda (ism, telefon, utm_source ...)
 */
export function normalizeIncoming(body) {
  let raw, meta = {}, labels = {};
  if (body.fields && typeof body.fields === 'object') {
    raw = body.fields;
    meta = body.meta && typeof body.meta === 'object' ? body.meta : {};
    labels = body.labels && typeof body.labels === 'object' ? body.labels : {};
  } else {
    raw = {};
    for (const [k, v] of Object.entries(body)) {
      if (['site', 'form', 'labels', 'meta'].includes(k)) continue;
      (TECH_KEYS.has(k) ? meta : raw)[k] = v;
    }
  }

  const fields = {}, cleanLabels = {};
  let name = '', phone = '';
  for (const [k0, v0] of Object.entries(raw).slice(0, 60)) {
    const k = cleanKey(k0), v = cleanVal(v0);
    if (!k || k === 'company') continue;
    if (!name && NAME_KEYS.includes(k)) { name = v; continue; }
    if (!phone && PHONE_KEYS.includes(k)) { phone = v; continue; }
    if (v === '') continue;
    fields[k] = v;
    if (labels[k0]) cleanLabels[k] = String(labels[k0]).trim().slice(0, 80);
  }
  const cleanMeta = Object.fromEntries(Object.entries(meta).slice(0, 40).map(([k, v]) => [cleanKey(k), cleanVal(v).slice(0, 500)]).filter(([k, v]) => k && v));

  return {
    site: cleanSiteKey(body.site) || 'v1',
    form: String(body.form || '').trim().slice(0, 60) || null,
    name: name.replace(/\s+/g, ' ').slice(0, 80),
    phone, fields, labels: cleanLabels, meta: cleanMeta,
  };
}

const parseSite = s => s && ({ ...s, fields: JSON.parse(s.fields || '[]') });

export const getSiteByKey = key => parseSite(db.prepare('SELECT * FROM sites WHERE key = ?').get(key));

export function listSites() {
  return db.prepare(`SELECT s.*, (SELECT COUNT(*) FROM leads l WHERE l.site = s.key AND NOT ${FOREIGN_SQL}) AS lead_count,
                            (SELECT MAX(created_at) FROM leads l WHERE l.site = s.key) AS last_lead_at
                     FROM sites s ORDER BY s.key`).all().map(parseSite);
}

// Sayt bo'lmasa yaratadi, formada yangi maydon kelsa — ro'yxatga qo'shadi (admin keyin nomini o'zgartiradi)
export function registerSiteFields(key, fieldKeys = [], labels = {}) {
  let site = getSiteByKey(key);
  if (!site) {
    db.prepare('INSERT INTO sites(key, name) VALUES (?, ?)').run(key, key.toUpperCase());
    site = getSiteByKey(key);
  }
  const known = new Set(site.fields.map(f => f.key));
  // kanban kartasida dastlab faqat birinchi 2 ta maydon ko'rinadi (admin keyin o'zgartiradi)
  let onCard = site.fields.filter(f => f.card).length;
  const added = fieldKeys.filter(k => !known.has(k)).map(k => ({ key: k, label: labels[k] || humanize(k), card: onCard++ < 2, hidden: false }));
  if (added.length) {
    db.prepare('UPDATE sites SET fields = ? WHERE id = ?').run(JSON.stringify([...site.fields, ...added]), site.id);
  }
  return site;
}

export function updateSite(id, { name, url, fields }) {
  const s = parseSite(db.prepare('SELECT * FROM sites WHERE id = ?').get(id));
  if (!s) return null;
  const nextFields = Array.isArray(fields)
    ? fields.map(f => ({ key: cleanKey(f.key), label: String(f.label || f.key).trim().slice(0, 80), card: !!f.card, hidden: !!f.hidden })).filter(f => f.key)
    : s.fields;
  const uniq = [...new Map(nextFields.map(f => [f.key, f])).values()];
  db.prepare('UPDATE sites SET name = ?, url = ?, fields = ? WHERE id = ?')
    .run(name !== undefined ? String(name).trim().slice(0, 80) || s.key : s.name, url !== undefined ? String(url).trim().slice(0, 300) || null : s.url, JSON.stringify(uniq), id);
  return getSiteByKey(s.key);
}

export function createSite({ key, name, url }) {
  const k = cleanSiteKey(key);
  if (!k) throw new Error('Sayt kaliti: lotin harf, raqam, - _');
  if (getSiteByKey(k)) throw new Error('Bu kalit band');
  db.prepare('INSERT INTO sites(key, name, url) VALUES (?, ?, ?)').run(k, String(name || k).trim().slice(0, 80), url ? String(url).trim().slice(0, 300) : null);
  return getSiteByKey(k);
}
