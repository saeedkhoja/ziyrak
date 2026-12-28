// SQLite baza (Node.js ichidagi node:sqlite — qo'shimcha o'rnatish shart emas)
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import bcrypt from 'bcryptjs';

const DATA_DIR = process.env.DATA_DIR || join(import.meta.dirname, '..', 'data');
mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(join(DATA_DIR, 'crm.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  login         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('admin','operator')),
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS leads (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  public_id         TEXT,
  name              TEXT NOT NULL DEFAULT '',
  phone             TEXT NOT NULL,
  site              TEXT,               -- qaysi landing: v1, v2 ...
  form              TEXT,               -- sahifadagi qaysi forma
  fields            TEXT NOT NULL DEFAULT '{}',  -- formadagi ixtiyoriy maydonlar (yosh, shahar ...)
  status            TEXT NOT NULL DEFAULT 'yangi'
                    CHECK (status IN ('yangi','boglanildi','qayta_aloqa','sotildi','muvaffaqiyatli','sotib_bolmaydi')),
  assigned_to       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  assigned_at       TEXT,
  callback_at       TEXT,
  callback_note     TEXT,
  callback_notified INTEGER NOT NULL DEFAULT 0,
  source            TEXT,
  meta              TEXT NOT NULL DEFAULT '{}',
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  status_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS leads_assigned ON leads(assigned_to, status);
CREATE INDEX IF NOT EXISTS leads_callback ON leads(status, callback_at, callback_notified);
CREATE INDEX IF NOT EXISTS leads_phone    ON leads(phone);

-- Landing saytlar (v1, v2 ...) va ularning forma maydonlari sozlamasi
CREATE TABLE IF NOT EXISTS sites (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  key        TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  url        TEXT,
  fields     TEXT NOT NULL DEFAULT '[]',  -- [{key, label, card, hidden}]
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS lead_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id     INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  type        TEXT NOT NULL,          -- created | assigned | status | comment
  from_status TEXT,
  to_status   TEXT,
  text        TEXT,
  callback_at TEXT,
  at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS events_lead ON lead_events(lead_id, at);
CREATE INDEX IF NOT EXISTS events_at   ON lead_events(at);

-- Takror deb birlashtirilgan leadlarning asl nusxasi (xato bo'lsa tiklash uchun)
CREATE TABLE IF NOT EXISTS merged_leads (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id INTEGER NOT NULL,
  into_id INTEGER NOT NULL,
  data    TEXT NOT NULL,
  user_id INTEGER,
  at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS push_subs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint   TEXT NOT NULL UNIQUE,
  keys       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`);

// Eski bazalarni yangi ustunlarga moslash
{
  const cols = new Set(db.prepare('PRAGMA table_info(leads)').all().map(c => c.name));
  if (!cols.has('site')) db.exec('ALTER TABLE leads ADD COLUMN site TEXT');
  if (!cols.has('form')) db.exec('ALTER TABLE leads ADD COLUMN form TEXT');
  if (!cols.has('fields')) db.exec("ALTER TABLE leads ADD COLUMN fields TEXT NOT NULL DEFAULT '{}'");
  if (!cols.has('order_address')) db.exec('ALTER TABLE leads ADD COLUMN order_address TEXT'); // sotilganda: buyurtma qayerga yuboriladi
  if (!cols.has('sale_amount')) db.exec('ALTER TABLE leads ADD COLUMN sale_amount INTEGER'); // sotildi: necha so'mga sotilgan
  if (!cols.has('sold_at')) {   // sotuv bo'lgan vaqt (tushum shu sana bo'yicha)
    db.exec('ALTER TABLE leads ADD COLUMN sold_at TEXT');
    db.exec("UPDATE leads SET sold_at = status_at WHERE status = 'sotildi'");
  }
  if (!cols.has('delivered_at')) db.exec('ALTER TABLE leads ADD COLUMN delivered_at TEXT'); // muvaffaqiyatli: mijozga yetkazildi
  db.exec('CREATE INDEX IF NOT EXISTS leads_sold ON leads(status, status_at)');
  db.exec('CREATE INDEX IF NOT EXISTS leads_site ON leads(site, created_at)');
}

// Eski bazada holatlar CHECK'ida 'muvaffaqiyatli' yo'q — SQLite CHECK'ni o'zgartira olmaydi,
// shuning uchun jadval qayta quriladi (rasmiy 12 qadamli usul; foreign_keys o'chiq turadi, aks holda
// eski jadvalni o'chirish lead_events'ni ham o'chirib yuboradi).
{
  const sql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'leads'").get().sql;
  if (!sql.includes("'muvaffaqiyatli'")) {
    const newSql = sql.replace("'sotildi','sotib_bolmaydi'", "'sotildi','muvaffaqiyatli','sotib_bolmaydi'");
    if (newSql === sql) throw new Error('leads jadvalidagi holatlar ro‘yxatini yangilab bo‘lmadi');
    const indexes = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'leads' AND sql IS NOT NULL").all().map(r => r.sql);
    const colList = db.prepare('PRAGMA table_info(leads)').all().map(c => `"${c.name}"`).join(', ');
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec('BEGIN');
    try {
      db.exec(newSql.replace(/CREATE TABLE\s+(IF NOT EXISTS\s+)?"?leads"?/i, 'CREATE TABLE leads_new'));
      db.exec(`INSERT INTO leads_new (${colList}) SELECT ${colList} FROM leads`);
      db.exec('DROP TABLE leads');
      db.exec('ALTER TABLE leads_new RENAME TO leads');
      for (const i of indexes) db.exec(i);
      const bad = db.prepare('PRAGMA foreign_key_check').all();
      if (bad.length) throw new Error('foreign_key_check: ' + JSON.stringify(bad.slice(0, 3)));
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    finally { db.exec('PRAGMA foreign_keys = ON'); }
    console.log("Baza yangilandi: 'muvaffaqiyatli' holati qo'shildi");
  }
}

export const STATUSES = ['yangi', 'boglanildi', 'qayta_aloqa', 'sotildi', 'muvaffaqiyatli', 'sotib_bolmaydi'];
// sotuv bo'lgan holatlar: sotildi — mahsulot mijozga chiqib ketyapti, muvaffaqiyatli — yetkazildi, sotuv yakunlandi
export const SOLD = ['sotildi', 'muvaffaqiyatli'];
// Boshqa davlat raqami (+998 va 9 ta raqam ko'rinishida emas): alohida kanban ustunida turadi, ro'yxat va hisobotlarga kirmaydi.
// Sotuv bo'lsa odatdagi ustunga o'tadi — tushum va kuryer ro'yxatidan tushib qolmasin. (leads jadvali "l" bo'lishi kerak)
export const FOREIGN_SQL = "(l.phone NOT GLOB '+998[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]' AND l.status NOT IN ('sotildi','muvaffaqiyatli'))";
export const isForeignPhone = p => !/^\+998\d{9}$/.test(p);
export const now = () => new Date().toISOString();

export function getSetting(key, fallback = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? JSON.parse(row.value) : fallback;
}
export function setSetting(key, value) {
  db.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, JSON.stringify(value));
}

export function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

export function addEvent(leadId, userId, type, { from = null, to = null, text = null, callbackAt = null } = {}) {
  db.prepare('INSERT INTO lead_events(lead_id, user_id, type, from_status, to_status, text, callback_at, at) VALUES (?,?,?,?,?,?,?,?)')
    .run(leadId, userId ?? null, type, from, to, text, callbackAt, now());
}

// Bir martalik tuzatish: sotilgan lead keyin boshqa operatorga biriktirilgan bo'lsa, sotuv ham unga o'tib ketgan edi.
// Sotuvni operatorning o'zi belgilagan bo'lsa (tarixda bor) — sotuv unga qaytariladi. Admin belgilagan sotuvlarga tegilmaydi.
export function restoreSaleOwners() {
  if (getSetting('sale_owners_restored', false)) return;
  tx(() => {
    const leads = db.prepare(`SELECT l.id, l.assigned_to, l.sold_at, u.name FROM leads l LEFT JOIN users u ON u.id = l.assigned_to
                              WHERE l.status IN ('sotildi','muvaffaqiyatli')`).all();
    // hozirgi sotuvni boshlagan o'tish: sold_at ga eng yaqini
    const seller = db.prepare(`SELECT u.id, u.name, u.role FROM lead_events e JOIN users u ON u.id = e.user_id
      WHERE e.lead_id = ? AND e.type = 'status' AND e.to_status IN ('sotildi','muvaffaqiyatli')
        AND COALESCE(e.from_status, '') NOT IN ('sotildi','muvaffaqiyatli')
      ORDER BY ABS(julianday(e.at) - julianday(COALESCE(?, e.at))), e.id DESC LIMIT 1`);
    let n = 0;
    for (const l of leads) {
      const s = seller.get(l.id, l.sold_at);
      if (!s || s.role !== 'operator' || s.id === l.assigned_to) continue;
      db.prepare('UPDATE leads SET assigned_to = ?, updated_at = ? WHERE id = ?').run(s.id, now(), l.id);
      addEvent(l.id, null, 'comment', { text: `Sotuv haqiqiy sotuvchiga qaytarildi: ${l.name || 'operatorsiz'} → ${s.name}` });
      n++;
    }
    setSetting('sale_owners_restored', true);
    console.log(`Sotuvlar tekshirildi: ${leads.length} ta, haqiqiy sotuvchiga qaytarildi: ${n} ta`);
  });
}

// Birinchi ishga tushishda super admin yaratiladi
export function ensureAdmin() {
  const has = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").get().n;
  if (has) return;
  const login = process.env.ADMIN_LOGIN || 'admin';
  let password = process.env.ADMIN_PASSWORD;
  if (!password) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('ADMIN_PASSWORD berilmagan. Birinchi ishga tushirishda ADMIN_LOGIN va ADMIN_PASSWORD ni bering.');
    }
    password = 'admin123';
  }
  db.prepare("INSERT INTO users(login, name, password_hash, role) VALUES (?, ?, ?, 'admin')")
    .run(login, 'Super admin', bcrypt.hashSync(password, 10));
  console.log(`\n  Super admin yaratildi: login "${login}"${process.env.ADMIN_PASSWORD ? '' : `, parol "${password}" — kirgach albatta o'zgartiring`}\n`);
}
