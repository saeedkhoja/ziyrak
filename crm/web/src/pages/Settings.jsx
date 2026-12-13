import { useEffect, useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib.js';
import { enablePush, disablePush, pushSupported } from '../push.js';

export default function Settings() {
  const { user, toast, logout } = useApp();
  const admin = user.role === 'admin';
  const [auto, setAuto] = useState(null);
  const [pw, setPw] = useState({ old_password: '', new_password: '' });
  const [perm, setPerm] = useState(() => (pushSupported() ? Notification.permission : 'unsupported'));

  useEffect(() => { if (admin) api('/settings').then(s => setAuto(s.auto_assign)).catch(() => {}); }, [admin]);

  const toggleAuto = async v => {
    const s = await api('/settings', { method: 'PUT', body: { auto_assign: v } });
    setAuto(s.auto_assign);
    toast(v ? 'Yangi leadlar avtomatik taqsimlanadi' : 'Avtomatik taqsimlash o‘chirildi');
  };
  const changePw = async e => {
    e.preventDefault();
    try { await api('/me/password', { method: 'POST', body: pw }); setPw({ old_password: '', new_password: '' }); toast('Parol o‘zgartirildi'); }
    catch (e) { toast(e.message, { type: 'err' }); }
  };
  const turnOn = async () => {
    try { await enablePush(true); setPerm('granted'); toast('Bildirishnomalar yoqildi'); }
    catch (e) { setPerm(pushSupported() ? Notification.permission : 'unsupported'); toast(e.message, { type: 'err' }); }
  };
  const test = async () => {
    try { await enablePush(false); const r = await api('/push/test', { method: 'POST' }); toast(r.devices ? `Sinov xabari ${r.devices} ta qurilmaga yuborildi` : 'Obuna topilmadi — avval yoqing'); }
    catch (e) { toast(e.message, { type: 'err' }); }
  };

  return (
    <div className="page narrow">
      <header className="page-head"><h1>Sozlamalar</h1><button className="btn ghost sm only-mobile" onClick={logout}>Chiqish ({user.login})</button></header>

      <section className="card-box">
        <h3>Bildirishnomalar</h3>
        <p className="muted">Qayta aloqa vaqti kelganda{admin ? ' va yangi lead tushganda' : ' va sizga lead biriktirilganda'} shu qurilmaga push xabar keladi. Har bir telefon/kompyuterda alohida yoqing.</p>
        {perm === 'unsupported' && <p className="err">Bu brauzer push xabarlarni qo‘llamaydi. iPhone’da: Safari → Ulashish → “Bosh ekranga qo‘shish”, keyin ilovani bosh ekrandan oching.</p>}
        {perm === 'denied' && <p className="err">Bildirishnomalar bloklangan. Brauzer manzil satridagi qulf belgisidan ruxsat bering.</p>}
        <div className="row">
          {perm !== 'granted' && perm !== 'unsupported' && <button className="btn" onClick={turnOn}>Yoqish</button>}
          {perm === 'granted' && <>
            <button className="btn" onClick={test}>Sinov xabari</button>
            <button className="btn ghost" onClick={async () => { await disablePush(); toast('Bu qurilmada o‘chirildi'); }}>Bu qurilmada o‘chirish</button>
          </>}
        </div>
      </section>

      {admin && (
        <section className="card-box">
          <h3>Leadlarni taqsimlash</h3>
          <label className="switch">
            <input type="checkbox" checked={!!auto} disabled={auto === null} onChange={e => toggleAuto(e.target.checked)} />
            <span />
            <div><b>Yangi leadlarni avtomatik taqsimlash</b><p className="muted">Landingdan kelgan har bir lead eng kam ochiq leadi bor faol operatorga darhol biriktiriladi. O‘chiq bo‘lsa, leadlar “Taqsimlanmagan” bo‘lib turadi va siz o‘zingiz bo‘lib berasiz.</p></div>
          </label>
        </section>
      )}

      {admin && (
        <section className="card-box">
          <h3>Landing ulanishi</h3>
          <p className="muted">Landing versiyalari, forma maydonlari va ulash yo‘riqnomasi — <a href="/sites">Saytlar</a> sahifasida.</p>
        </section>
      )}

      <section className="card-box">
        <h3>Parolni o‘zgartirish</h3>
        <form className="stack" onSubmit={changePw}>
          <input className="input" type="password" placeholder="Eski parol" autoComplete="current-password" value={pw.old_password} onChange={e => setPw(p => ({ ...p, old_password: e.target.value }))} />
          <input className="input" type="password" placeholder="Yangi parol (kamida 6 belgi)" autoComplete="new-password" value={pw.new_password} onChange={e => setPw(p => ({ ...p, new_password: e.target.value }))} />
          <button className="btn" disabled={!pw.old_password || pw.new_password.length < 6}>Saqlash</button>
        </form>
      </section>
    </div>
  );
}
