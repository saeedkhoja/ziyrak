/* API, holatlar va vaqt yordamchilari */

export const STATUSES = [
  { key: 'yangi', label: 'Yangi', color: '#2A78D6' },
  { key: 'boglanildi', label: 'Bog‘lanildi', color: '#C2410C' },
  { key: 'qayta_aloqa', label: 'Qayta aloqa', color: '#7C5CD6' },
  { key: 'sotildi', label: 'Sotildi', hint: 'Mahsulot mijozga chiqib ketyapti', color: '#0E7490' },
  { key: 'muvaffaqiyatli', label: 'Muvaffaqiyatli sotuv', hint: 'Mijozga yetkazildi, sotuv bo‘ldi', color: '#1A9460' },
  { key: 'sotib_bolmaydi', label: 'Sotib bo‘lmaydi', color: '#9F1239' },
];
// sotuv bo'lgan holatlar (summa va manzil bor)
export const SOLD = ['sotildi', 'muvaffaqiyatli'];
export const isSold = s => SOLD.includes(s);
// Holat emas, alohida ustun: +998 00 000 00 00 ko'rinishida bo'lmagan raqamlar (server: FOREIGN_SQL)
export const FOREIGN = { key: 'xorijiy', label: 'Boshqa davlat raqami', hint: '+998 00 000 00 00 dan boshqa raqamlar', color: '#64748B' };
export const isForeign = l => !/^\+998\d{9}$/.test(l.phone) && !isSold(l.status);
export const STATUS = Object.fromEntries(STATUSES.map((s, i) => [s.key, { ...s, i }]));

const TOKEN_KEY = 'zr_crm_token';
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = t => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

export async function api(path, { method = 'GET', body, query } = {}) {
  let url = '/api' + path;
  if (query) {
    const q = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== ''));
    if ([...q].length) url += '?' + q;
  }
  const headers = { 'Content-Type': 'application/json' };
  const t = getToken();
  if (t) headers.Authorization = 'Bearer ' + t;
  const res = await fetch(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/auth/login') {
    setToken(null);
    window.dispatchEvent(new Event('zr-logout'));
  }
  if (!res.ok) throw Object.assign(new Error(data.error || 'Xatolik yuz berdi'), { data });
  return data;
}

/* ---------- vaqt ---------- */
const MONTHS = ['yan', 'fev', 'mar', 'apr', 'may', 'iyun', 'iyul', 'avg', 'sen', 'okt', 'noy', 'dek'];
const pad = n => String(n).padStart(2, '0');
export const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const dayRange = d => { const a = startOfDay(d); return { from: a.toISOString(), to: addDays(a, 1).toISOString() }; };
export const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function dayLabel(d) {
  const diff = Math.round((startOfDay(d) - startOfDay(new Date())) / 864e5);
  if (diff === 0) return 'Bugun';
  if (diff === -1) return 'Kecha';
  if (diff === 1) return 'Ertaga';
  return `${d.getDate()}-${MONTHS[d.getMonth()]}` + (d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : '');
}
export const fmtTime = iso => { if (!iso) return ''; const d = new Date(iso); return `${dayLabel(d)}, ${hm(d)}`; };
export const fmtDate = d => `${d.getDate()}-${MONTHS[d.getMonth()]}, ${['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'][d.getDay()]}`;
export function ago(iso) {
  const s = Math.round((Date.now() - new Date(iso)) / 1000);
  if (s < 60) return 'hozirgina';
  if (s < 3600) return `${Math.floor(s / 60)} daq oldin`;
  if (s < 86400) return `${Math.floor(s / 3600)} soat oldin`;
  return fmtTime(iso);
}
// datetime-local input uchun
export const toLocalInput = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${hm(d)}`;

export const fmtPhone = p => {
  const d = String(p || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('998')) return `+998 ${d.slice(3, 5)} ${d.slice(5, 8)}-${d.slice(8, 10)}-${d.slice(10)}`;
  return p;
};
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

/* ---------- pul (so'm) ---------- */
export const fmtNum = n => String(Math.round(+n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
export const fmtSum = n => fmtNum(n) + ' so‘m';
// katta summalar qisqa: 12,5 mln
export function fmtSumShort(n) {
  n = +n || 0;
  if (n >= 1e9) return (n / 1e9).toFixed(n >= 1e10 ? 0 : 1).replace('.', ',').replace(/,0$/, '') + ' mlrd';
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e8 ? 0 : 1).replace('.', ',').replace(/,0$/, '') + ' mln';
  return fmtNum(n);
}
// kiritilgan matndan son: "1 250 000" → 1250000
// himoyalangan faylni yuklab olish (token bilan)
export async function download(path, query, fallbackName) {
  const q = new URLSearchParams(Object.entries(query || {}).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  const res = await fetch('/api' + path + ([...q].length ? '?' + q : ''), { headers: { Authorization: 'Bearer ' + getToken() } });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Yuklab bo‘lmadi');
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '')?.[1] || fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const parseSum = v => { const n = Number(String(v || '').replace(/\D/g, '')); return n > 0 ? n : 0; };

/* ---------- dinamik forma maydonlari ----------
   Lead maydonlarini sayt sozlamasidagi tartib va nomlar bilan qaytaradi.
   Sozlamada yo'q maydonlar ham oxirida ko'rsatiladi (hech narsa yo'qolmaydi). */
export function leadFields(lead, site, { includeHidden = false } = {}) {
  const vals = lead?.fields || {};
  const out = [], seen = new Set();
  for (const f of site?.fields || []) {
    seen.add(f.key);
    if (vals[f.key] === undefined || vals[f.key] === '') continue;
    if (f.hidden && !includeHidden) continue;
    out.push({ key: f.key, label: f.label, value: vals[f.key], card: f.card });
  }
  for (const [k, v] of Object.entries(vals)) if (!seen.has(k) && v !== '') out.push({ key: k, label: k, value: v, card: false });
  return out;
}
export const displayName = l => l?.name || 'Ismsiz';
