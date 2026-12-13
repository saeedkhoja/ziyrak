import { useState } from 'react';
import { api } from '../lib.js';

export default function Login({ onLogin }) {
  const [role, setRole] = useState(() => localStorage.getItem('zr_role') || 'operator');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async e => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const r = await api('/auth/login', { method: 'POST', body: { login, password, role } });
      localStorage.setItem('zr_role', role);
      onLogin(r.token, r.user);
    } catch (e) { setErr(e.message); setBusy(false); }
  };

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        <div className="login-brand"><img src="/logo.webp" alt="" /><div><b>Ziyrak CRM</b><span>Leadlarni boshqarish</span></div></div>
        <div className="seg" role="tablist" aria-label="Kirish turi">
          {[['operator', 'Operator'], ['admin', 'Super admin']].map(([k, l]) => (
            <button type="button" role="tab" aria-selected={role === k} key={k} className={role === k ? 'on' : ''} onClick={() => setRole(k)}>{l}</button>
          ))}
        </div>
        <label className="lbl" htmlFor="login">Login</label>
        <input id="login" className="input" autoComplete="username" autoCapitalize="none" value={login} onChange={e => setLogin(e.target.value)} required autoFocus />
        <label className="lbl" htmlFor="pw">Parol</label>
        <input id="pw" className="input" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
        {err && <p className="err">{err}</p>}
        <button className="btn block" disabled={busy}>{busy ? 'Kirilmoqda…' : role === 'admin' ? 'Admin sifatida kirish' : 'Operator sifatida kirish'}</button>
      </form>
    </div>
  );
}
