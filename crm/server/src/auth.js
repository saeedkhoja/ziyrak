import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import { db, getSetting, setSetting } from './db.js';

function secret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  let s = getSetting('jwt_secret');
  if (!s) { s = randomBytes(48).toString('hex'); setSetting('jwt_secret', s); }
  return s;
}
const SECRET = secret();

export const signToken = user =>
  jwt.sign({ sub: user.id, role: user.role }, SECRET, { expiresIn: '30d' });

export const publicUser = u => u && ({ id: u.id, login: u.login, name: u.name, role: u.role, active: !!u.active });

export function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Kirish talab qilinadi' });
  try {
    const p = jwt.verify(token, SECRET);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(p.sub);
    if (!user || !user.active) return res.status(401).json({ error: 'Foydalanuvchi faol emas' });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Sessiya tugagan, qayta kiring' });
  }
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Faqat super admin uchun' });
  next();
}
