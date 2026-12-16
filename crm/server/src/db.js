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
                    CHECK (status IN ('yangi','boglanildi','qayta_aloqa','sotildi','sotib_bolmaydi')),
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
  db.exec('CREATE INDEX IF NOT EXISTS leads_sold ON leads(status, status_at)');
  db.exec('CREATE INDEX IF NOT EXISTS leads_site ON leads(site, created_at)');
}

export const STATUSES = ['yangi', 'boglanildi', 'qayta_aloqa', 'sotildi', 'sotib_bolmaydi'];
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
