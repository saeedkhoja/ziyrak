// Web Push: qayta aloqa vaqti kelganda operator telefoniga/kompyuteriga bildirishnoma
import * as webpush from 'web-push';
import { db, getSetting, setSetting, now, FOREIGN_SQL } from './db.js';

let keys = getSetting('vapid');
if (!keys) { keys = webpush.generateVAPIDKeys(); setSetting('vapid', keys); }
webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@example.com', keys.publicKey, keys.privateKey);

export const vapidPublicKey = keys.publicKey;

export function saveSubscription(userId, sub) {
  if (!sub?.endpoint || !sub?.keys) throw new Error('Noto‘g‘ri obuna');
  db.prepare(`INSERT INTO push_subs(user_id, endpoint, keys) VALUES (?,?,?)
              ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, keys = excluded.keys`)
    .run(userId, sub.endpoint, JSON.stringify(sub.keys));
}

export function removeSubscription(endpoint) {
  db.prepare('DELETE FROM push_subs WHERE endpoint = ?').run(endpoint);
}

export async function pushToUser(userId, payload) {
  const subs = db.prepare('SELECT * FROM push_subs WHERE user_id = ?').all(userId);
  const body = JSON.stringify(payload);
  await Promise.all(subs.map(async s => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: JSON.parse(s.keys) }, body, { TTL: 3600 });
    } catch (e) {
      // obuna eskirgan — o'chiramiz
      if (e.statusCode === 404 || e.statusCode === 410) removeSubscription(s.endpoint);
      else console.warn('push xato:', e.statusCode || e.message);
    }
  }));
  return subs.length;
}

export async function pushToAdmins(payload) {
  const admins = db.prepare("SELECT id FROM users WHERE role = 'admin' AND active = 1").all();
  for (const a of admins) await pushToUser(a.id, payload);
}

// Har 20 soniyada: vaqti kelgan "qayta aloqa"larni tekshiradi
export function startCallbackScheduler() {
  const tick = async () => {
    const due = db.prepare(`SELECT id, name, phone, callback_note, callback_at, assigned_to FROM leads l
                            WHERE NOT ${FOREIGN_SQL} AND status = 'qayta_aloqa' AND callback_notified = 0
                              AND callback_at IS NOT NULL AND callback_at <= ? AND assigned_to IS NOT NULL`).all(now());
    for (const l of due) {
      db.prepare('UPDATE leads SET callback_notified = 1 WHERE id = ?').run(l.id);
      await pushToUser(l.assigned_to, {
        title: `Qayta aloqa vaqti: ${l.name}`,
        body: `${l.phone}${l.callback_note ? ' — ' + l.callback_note : ''}`,
        url: `/?lead=${l.id}`,
        tag: `cb-${l.id}`,
      });
    }
  };
  setInterval(() => tick().catch(e => console.error('scheduler:', e)), 20_000);
  tick().catch(() => {});
}
