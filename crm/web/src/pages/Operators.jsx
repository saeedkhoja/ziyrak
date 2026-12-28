import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../App.jsx';
import { api, pct } from '../lib.js';
import { Icon, Modal, Spinner } from '../ui.jsx';
import Ranking from '../Ranking.jsx';
import { useRange } from '../useRange.jsx';

export default function Operators() {
  const { version, bump, toast, user } = useApp();
  const [users, setUsers] = useState(null);
  const [edit, setEdit] = useState(null); // {} — yangi, user — tahrirlash

  useEffect(() => { api('/users').then(setUsers).catch(e => toast(e.message, { type: 'err' })); }, [version, toast]);

  const { range, picker } = useRange();
  const [ranking, setRanking] = useState(null);
  useEffect(() => {
    let stop = false;
    const load = quiet => api('/stats', { query: range })
      .then(d => { if (!stop) setRanking(d.ranking); })
      .catch(e => { if (!stop && !quiet) toast(e.message, { type: 'err' }); });
    load();
    const t = setInterval(() => load(true), 60000);
    return () => { stop = true; clearInterval(t); };
  }, [range, version, toast]);

  return (
    <div className="page">
      <header className="page-head">
        <h1>Operatorlar</h1>
        <button className="btn" onClick={() => setEdit({})}><Icon name="plus" size={16} />Operator qo‘shish</button>
      </header>
      {ranking?.length > 0 && <>
        <div className="rk-range">{picker}</div>
        <Ranking list={ranking} />
      </>}
      {!users ? <Spinner /> : (
        <div className="ops">
          {users.map(u => (
            <div key={u.id} className={'op-card' + (u.active ? '' : ' off')}>
              <div className="avatar lg">{u.name.slice(0, 1).toUpperCase()}</div>
              <div className="op-main">
                <b>{u.name}</b>
                <span className="muted">@{u.login} · {u.role === 'admin' ? 'Super admin' : 'Operator'}{!u.active && ' · o‘chirilgan'}</span>
                {u.role === 'operator' && (
                  <div className="op-stats">
                    <span><b>{u.open_leads}</b> ochiq</span>
                    <span><b>{u.total_leads}</b> jami</span>
                    <span><b>{u.done}</b> muvaffaqiyatli</span>
                    <span><b>{u.plain}</b> oddiy sotuv</span>
                    <span><b>{pct(u.done + u.plain, u.total_leads)}%</b> konversiya</span>
                  </div>
                )}
              </div>
              {(u.role === 'operator' || u.id !== user.id) && <div className="op-actions">
                {u.role === 'operator' && <>
                  <Link className="btn sm" to={`/board?op=${u.id}`}><Icon name="board" size={15} />Kanban</Link>
                  <Link className="btn ghost sm" to={`/?op=${u.id}`}><Icon name="chart" size={15} />Natijalar</Link>
                </>}
                {u.id !== user.id && <button className="btn ghost sm" onClick={() => setEdit(u)}>Tahrirlash</button>}
              </div>}
            </div>
          ))}
        </div>
      )}
      {edit && <UserForm u={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); bump(); }} />}
    </div>
  );
}

function UserForm({ u, onClose, onSaved }) {
  const { toast } = useApp();
  const isNew = !u.id;
  const [v, setV] = useState({ name: u.name || '', login: u.login || '', password: '', role: u.role || 'operator', active: u.active ?? true, release_leads: true });
  const [err, setErr] = useState('');
  const ch = k => e => setV(x => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const submit = async e => {
    e?.preventDefault();
    try {
      if (isNew) await api('/users', { method: 'POST', body: v });
      else await api(`/users/${u.id}`, { method: 'PATCH', body: { name: v.name, password: v.password || undefined, active: v.active, release_leads: !v.active && v.release_leads } });
      toast(isNew ? 'Qo‘shildi' : 'Saqlandi'); onSaved();
    } catch (e) { setErr(e.message); }
  };
  return (
    <Modal title={isNew ? 'Yangi foydalanuvchi' : u.name} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Bekor</button><button className="btn" onClick={submit}>Saqlash</button></>}>
      <form className="stack" onSubmit={submit}>
        <label className="lbl">Ism</label><input className="input" value={v.name} onChange={ch('name')} autoFocus />
        {isNew && <>
          <label className="lbl">Login</label><input className="input" autoCapitalize="none" value={v.login} onChange={ch('login')} placeholder="masalan: dilnoza" />
          <label className="lbl">Kirish turi</label>
          <select className="input" value={v.role} onChange={ch('role')}><option value="operator">Operator</option><option value="admin">Super admin</option></select>
        </>}
        <label className="lbl">{isNew ? 'Parol' : 'Yangi parol (o‘zgartirmasangiz bo‘sh qoldiring)'}</label>
        <input className="input" type="text" autoComplete="new-password" value={v.password} onChange={ch('password')} />
        {!isNew && <>
          <label className="check"><input type="checkbox" checked={v.active} onChange={ch('active')} /> Faol (tizimga kira oladi)</label>
          {!v.active && u.role === 'operator' && <label className="check"><input type="checkbox" checked={v.release_leads} onChange={ch('release_leads')} /> Ochiq leadlarini “taqsimlanmagan”ga qaytarish</label>}
        </>}
        {err && <p className="err">{err}</p>}
        <button hidden />
      </form>
    </Modal>
  );
}
