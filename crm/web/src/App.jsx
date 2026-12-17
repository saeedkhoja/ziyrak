import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { NavLink, Navigate, Outlet, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import { api, getToken, setToken, STATUS, fmtTime, fmtPhone, toLocalInput, addDays, displayName, fmtNum, fmtSum, parseSum, isSold } from './lib.js';
import { enablePush, pushSupported, registerSW } from './push.js';
import { Icon, Modal, useMobile } from './ui.jsx';
import Login from './pages/Login.jsx';
import Board from './pages/Board.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Leads from './pages/Leads.jsx';
import Operators from './pages/Operators.jsx';
import Activity from './pages/Activity.jsx';
import Callbacks from './pages/Callbacks.jsx';
import Settings from './pages/Settings.jsx';
import Sites from './pages/Sites.jsx';
import LeadDrawer from './LeadDrawer.jsx';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

/* ================= Ilova holati ================= */
export default function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!getToken());
  const [toasts, setToasts] = useState([]);
  const [version, setVersion] = useState(0);   // ma'lumot o'zgarganda sahifalar qayta yuklanadi
  const [dialog, setDialog] = useState(null);  // holat o'zgartirish oynasi
  const [operators, setOperators] = useState([]);
  const [sites, setSites] = useState({}); // kalit → sayt (maydon nomlari bilan)

  const toast = useCallback((text, opts = {}) => {
    const id = Math.random().toString(36).slice(2);
    setToasts(t => [...t, { id, text, ...opts }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), opts.ms || 4500);
  }, []);
  const bump = useCallback(() => setVersion(v => v + 1), []);

  const logout = useCallback(() => { setToken(null); setUser(null); }, []);
  useEffect(() => {
    const h = () => setUser(null);
    window.addEventListener('zr-logout', h);
    return () => window.removeEventListener('zr-logout', h);
  }, []);
  useEffect(() => {
    if (!getToken()) return;
    api('/me').then(setUser).catch(() => setToken(null)).finally(() => setReady(true));
  }, []);
  useEffect(() => {
    if (!user) return;
    api('/sites').then(list => setSites(Object.fromEntries(list.map(s => [s.key, s])))).catch(() => {});
  }, [user, version]);
  useEffect(() => {
    if (user?.role !== 'admin') return;
    api('/users').then(us => setOperators(us.filter(u => u.role === 'operator'))).catch(() => {});
  }, [user, version]);

  // Holatni o'zgartirish: qayta aloqa / sotildi / sotib bo'lmaydi — oyna orqali, qolganlari darhol (bekor qilish imkoni bilan).
  // Muvaffaqiyatli: summa va manzil oldindan bo'lsa — darhol, bo'lmasa (yoki qayta tahrirlash) — oyna orqali.
  const changeStatus = useCallback((lead, to, onLocal) => {
    const soldForm = to === 'sotildi' || (to === 'muvaffaqiyatli' && (lead.status === to || !lead.sale_amount || !lead.order_address));
    if (lead.status === to && to !== 'qayta_aloqa' && !soldForm) return; // qayta aloqa vaqti, summa va manzilni qayta belgilash mumkin
    if (to === 'qayta_aloqa' || to === 'sotib_bolmaydi' || soldForm) {
      setDialog({ lead, to, onLocal });
      return;
    }
    const prev = lead.status;
    onLocal?.({ ...lead, status: to, status_at: new Date().toISOString() });
    api(`/leads/${lead.id}/status`, { method: 'POST', body: { status: to } })
      .then(updated => {
        onLocal?.(updated);
        bump();
        toast(`${displayName(lead)} → ${STATUS[to].label}`, {
          action: prev === 'qayta_aloqa' ? null : {
            label: 'Bekor qilish',
            fn: () => api(`/leads/${lead.id}/status`, { method: 'POST', body: { status: prev, order_address: lead.order_address, sale_amount: lead.sale_amount } }).then(u => { onLocal?.(u); bump(); }),
          },
        });
      })
      .catch(e => { onLocal?.(lead); toast(e.message, { type: 'err' }); });
  }, [bump, toast]);

  if (!ready) return null;
  const value = { user, setUser, logout, toast, version, bump, changeStatus, operators, sites };

  return (
    <Ctx.Provider value={value}>
      {!user ? <Login onLogin={(token, u) => { setToken(token); setUser(u); }} /> : (
        <Routes>
          <Route element={<Layout />}>
            {user.role === 'admin' ? <>
              <Route index element={<Dashboard />} />
              <Route path="board" element={<Board />} />
              <Route path="leads" element={<Leads />} />
              <Route path="operators" element={<Operators />} />
              <Route path="sites" element={<Sites />} />
              <Route path="activity" element={<Activity />} />
            </> : <>
              <Route index element={<Board />} />
              <Route path="callbacks" element={<Callbacks />} />
              <Route path="stats" element={<Dashboard />} />
            </>}
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      )}
      {dialog && <StatusDialog {...dialog} onClose={() => setDialog(null)} />}
      <div className="toasts" aria-live="polite">
        {toasts.map(t => (
          <div key={t.id} className={'toast ' + (t.type || '')}>
            <span>{t.text}</span>
            {t.action && <button onClick={() => { t.action.fn(); setToasts(x => x.filter(y => y.id !== t.id)); }}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

/* ================= Qayta aloqa / Sotib bo'lmaydi oynasi ================= */
const REASONS = ['Qimmat', 'Kerak emas', 'Javob bermadi', 'Boshqa joydan oldi', 'Noto‘g‘ri raqam'];
function quickTimes() {
  const n = new Date();
  const at = (d, h, m = 0) => { const x = new Date(d); x.setHours(h, m, 0, 0); return x; };
  const list = [
    ['1 soatdan keyin', new Date(n.getTime() + 3600e3)],
    ['3 soatdan keyin', new Date(n.getTime() + 3 * 3600e3)],
  ];
  if (n.getHours() < 17) list.push(['Bugun 18:00', at(n, 18)]);
  list.push(['Ertaga 10:00', at(addDays(n, 1), 10)], ['Ertaga 15:00', at(addDays(n, 1), 15)]);
  return list;
}

function StatusDialog({ lead, to, onLocal, onClose }) {
  const { toast, bump } = useApp();
  const isCb = to === 'qayta_aloqa';
  const isSoldTo = isSold(to);
  const [comment, setComment] = useState(lead.status === 'qayta_aloqa' && isCb ? lead.callback_note || '' : '');
  const [address, setAddress] = useState(lead.order_address || '');
  const [amount, setAmount] = useState(lead.sale_amount ? fmtNum(lead.sale_amount) : '');
  const [when, setWhen] = useState(() => toLocalInput(lead.callback_at && isCb ? new Date(lead.callback_at) : new Date(Date.now() + 3600e3)));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async e => {
    e?.preventDefault();
    if (isCb && !comment.trim()) return setErr('Izoh yozing: mijoz bilan nima kelishildi?');
    if (isCb && !when) return setErr('Qayta aloqa vaqtini tanlang');
    if (isSoldTo && !parseSum(amount)) return setErr('Necha so‘mga sotilganini yozing');
    if (isSoldTo && !address.trim()) return setErr('Buyurtma qayerga yuborilishini yozing');
    setBusy(true);
    try {
      const body = isSoldTo ? { status: to, order_address: address, sale_amount: parseSum(amount) } : { status: to, comment, callback_at: isCb ? new Date(when).toISOString() : undefined };
      const u = await api(`/leads/${lead.id}/status`, { method: 'POST', body });
      onLocal?.(u); bump();
      toast(isCb ? `Qayta aloqa: ${fmtTime(u.callback_at)} — eslatma keladi` : isSoldTo ? `${STATUS[to].label}: ${displayName(lead)} — ${fmtSum(u.sale_amount)}` : `${displayName(lead)} → ${STATUS[to].label}`);
      onClose();
    } catch (e) { setErr(e.message); setBusy(false); }
  };

  return (
    <Modal title={isCb ? 'Qayta aloqa' : to === 'muvaffaqiyatli' ? 'Muvaffaqiyatli sotuv' : isSoldTo ? 'Buyurtmani tasdiqlash' : 'Sotib bo‘lmaydi'} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Bekor</button><button className="btn" style={{ background: STATUS[to].color }} disabled={busy} onClick={submit}>{isSoldTo ? 'Tasdiqlash' : 'Saqlash'}</button></>}>
      <form onSubmit={submit} className="stack">
        <div className="lead-mini"><b>{displayName(lead)}</b><span>{fmtPhone(lead.phone)}</span></div>
        {isSoldTo ? <>
          {STATUS[to].hint && <p className="dlg-hint" style={{ '--c': STATUS[to].color }}>{STATUS[to].hint}</p>}
          <label className="lbl" htmlFor="sale-amount">Necha so‘mga sotildi?</label>
          <div className="sum-input">
            <input id="sale-amount" className="input" inputMode="numeric" autoComplete="off" autoFocus placeholder="Masalan: 450 000"
              value={amount} onChange={e => { const n = parseSum(e.target.value); setAmount(n ? fmtNum(n) : ''); setErr(''); }} />
            <span>so‘m</span>
          </div>
          <label className="lbl" htmlFor="order-address">Buyurtma qayerga yuboriladi?</label>
          <textarea id="order-address" className="input" rows={3} value={address} onChange={e => { setAddress(e.target.value); setErr(''); }}
            placeholder="Masalan: Toshkent, Chilonzor 9-kvartal, 12-uy, 45-xonadon" />
          {err && <p className="err">{err}</p>}
        </> : <>
        {isCb && <>
          <label className="lbl">Qachon qo‘ng‘iroq qilish kerak?</label>
          <div className="chips">
            {quickTimes().map(([label, d]) => (
              <button type="button" key={label} className={'chip' + (toLocalInput(d) === when ? ' on' : '')} onClick={() => setWhen(toLocalInput(d))}>{label}</button>
            ))}
          </div>
          <input className="input" type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} required />
        </>}
        {!isCb && <div className="chips">
          {REASONS.map(r => <button type="button" key={r} className={'chip' + (comment === r ? ' on' : '')} onClick={() => setComment(r)}>{r}</button>)}
        </div>}
        <label className="lbl">{isCb ? 'Izoh (majburiy)' : 'Sabab (ixtiyoriy)'}</label>
        <textarea className="input" rows={3} autoFocus value={comment} onChange={e => { setComment(e.target.value); setErr(''); }}
          placeholder={isCb ? 'Masalan: kechqurun eri bilan maslahatlashib javob beradi' : 'Nima uchun olmadi?'} />
        {err && <p className="err">{err}</p>}
        </>}
      </form>
    </Modal>
  );
}

/* ================= Asosiy karkas ================= */
function Layout() {
  const { user, logout } = useApp();
  const [sp, setSp] = useSearchParams();
  const leadId = sp.get('lead');
  const admin = user.role === 'admin';
  const nav = admin
    ? [['/', 'chart', 'Dashboard'], ['/board', 'board', 'Kanban'], ['/leads', 'list', 'Leadlar'], ['/operators', 'users', 'Operatorlar'], ['/sites', 'globe', 'Saytlar'], ['/activity', 'activity', 'Jurnal']]
    : [['/', 'board', 'Bugun'], ['/callbacks', 'clock', 'Qayta aloqa'], ['/stats', 'chart', 'Natijalarim']];
  nav.push(['/settings', 'gear', 'Sozlamalar']);
  const mobile = useMobile();
  const [menu, setMenu] = useState(false);
  const loc = useLocation();
  useEffect(() => setMenu(false), [loc.pathname]);
  // Telefonda pastki panelga 4 tadan ortiq bo'lim sig'maydi — qolganlari "Menyu" ichida
  const primary = mobile && nav.length > 5 ? nav.slice(0, 4) : nav;
  const rest = nav.filter(n => !primary.includes(n));
  const restActive = rest.some(([to]) => (to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(to)));

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand"><img src="/logo.webp" alt="" /><div><b>Ziyrak CRM</b><span>{admin ? 'Super admin' : 'Operator'}</span></div></div>
        <nav>
          {primary.map(([to, icon, label]) => (
            <NavLink key={to} to={to} end={to === '/'} className="nav-a"><Icon name={icon} /><span>{label}</span></NavLink>
          ))}
          {rest.length > 0 && (
            <button className={'nav-a' + (restActive || menu ? ' active' : '')} onClick={() => setMenu(true)} aria-haspopup="dialog">
              <Icon name="menu" /><span>Menyu</span>
            </button>
          )}
        </nav>
        <div className="me">
          <div className="avatar">{user.name.slice(0, 1).toUpperCase()}</div>
          <div className="me-t"><b>{user.name}</b><span>@{user.login}</span></div>
          <button className="icon-btn" onClick={logout} title="Chiqish" aria-label="Chiqish"><Icon name="logout" /></button>
        </div>
      </aside>
      <main className="main">
        <PushBanner />
        <Outlet />
      </main>
      {menu && (
        <Modal title="Menyu" onClose={() => setMenu(false)}>
          <div className="msheet-me">
            <div className="avatar lg">{user.name.slice(0, 1).toUpperCase()}</div>
            <div className="me-t"><b>{user.name}</b><span>@{user.login} · {admin ? 'Super admin' : 'Operator'}</span></div>
          </div>
          <nav className="msheet">
            {rest.map(([to, icon, label]) => (
              <NavLink key={to} to={to} end={to === '/'} className="msheet-a"><Icon name={icon} /><span>{label}</span><Icon name="right" size={16} /></NavLink>
            ))}
            <button className="msheet-a danger-t" onClick={logout}><Icon name="logout" /><span>Chiqish</span></button>
          </nav>
        </Modal>
      )}
      {!admin && <ReminderWatcher />}
      {leadId && <LeadDrawer id={+leadId} onClose={() => { sp.delete('lead'); setSp(sp, { replace: true }); }} />}
    </div>
  );
}

/* Bildirishnomalarni yoqish taklifi */
function PushBanner() {
  const { toast } = useApp();
  const [state, setState] = useState(() => (pushSupported() ? Notification.permission : 'unsupported'));
  const [hidden, setHidden] = useState(() => sessionStorage.getItem('zr_pushbanner') === '0');
  useEffect(() => {
    registerSW();
    if (state === 'granted') enablePush(false).catch(() => {});
  }, [state]);
  if (state !== 'default' || hidden) return null;
  return (
    <div className="banner">
      <Icon name="bell" />
      <span><b>Bildirishnomalarni yoqing</b> — qayta aloqa vaqti kelganda va yangi lead biriktirilganda telefoningizga xabar keladi.</span>
      <button className="btn sm" onClick={() => enablePush(true).then(() => { setState('granted'); toast('Bildirishnomalar yoqildi'); }).catch(e => { setState(Notification.permission); toast(e.message, { type: 'err' }); })}>Yoqish</button>
      <button className="icon-btn" aria-label="Yopish" onClick={() => { sessionStorage.setItem('zr_pushbanner', '0'); setHidden(true); }}><Icon name="x" /></button>
    </div>
  );
}

/* Ilova ochiq turganda ham qayta aloqa vaqtini eslatadi (push'ga qo'shimcha) */
function ReminderWatcher() {
  const { toast } = useApp();
  const [sp, setSp] = useSearchParams();
  const spRef = useRef(sp); spRef.current = sp;
  useEffect(() => {
    let stop = false;
    const shown = new Set(JSON.parse(sessionStorage.getItem('zr_shown') || '[]'));
    const check = async () => {
      try {
        const { items } = await api('/reminders');
        if (stop) return;
        const nowMs = Date.now();
        for (const r of items) {
          const key = r.id + '@' + r.callback_at;
          if (new Date(r.callback_at).getTime() <= nowMs && !shown.has(key)) {
            shown.add(key);
            beep();
            toast(`⏰ Qayta aloqa vaqti: ${r.name || r.phone}${r.callback_note ? ' — ' + r.callback_note : ''}`, {
              ms: 15000, type: 'warn',
              action: { label: 'Ochish', fn: () => { const s = new URLSearchParams(spRef.current); s.set('lead', r.id); setSp(s); } },
            });
          }
        }
        sessionStorage.setItem('zr_shown', JSON.stringify([...shown]));
      } catch { /* tarmoq xatosi — keyingi safar */ }
    };
    check();
    const t = setInterval(check, 30000);
    return () => { stop = true; clearInterval(t); };
  }, [toast, setSp]);
  return null;
}

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination); o.frequency.value = 880;
    g.gain.setValueAtTime(0.15, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    o.start(); o.stop(ctx.currentTime + 0.5);
  } catch { /* ovoz yo'q */ }
}
