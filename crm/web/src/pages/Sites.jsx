import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../App.jsx';
import { api, fmtTime } from '../lib.js';
import { Icon, Modal, Spinner, Empty } from '../ui.jsx';

// Landing versiyalari (v1, v2 ...) va ularning formalaridagi maydonlar
export default function Sites() {
  const { version, bump, toast } = useApp();
  const [list, setList] = useState(null);
  const [edit, setEdit] = useState(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => { api('/sites').then(setList).catch(e => toast(e.message, { type: 'err' })); }, [version, toast]);
  const endpoint = `${location.origin}/api/public/leads`;

  return (
    <div className="page">
      <header className="page-head">
        <h1>Saytlar va formalar</h1>
        <button className="btn" onClick={() => setAdding(true)}><Icon name="plus" size={16} />Sayt qo‘shish</button>
      </header>
      <p className="muted intro">
        Har bir landing versiyasi (v1, v2, v3 …) bu yerda alohida sayt. Saytdan birinchi lead kelganda u <b>o‘zi qo‘shiladi</b>,
        formadagi yangi maydonlar (yosh, shahar …) ham o‘zi paydo bo‘ladi. Siz faqat nomlarini va kartada nima ko‘rinishini sozlaysiz.
      </p>

      {!list ? <Spinner /> : !list.length ? <Empty>Hali sayt yo‘q — birinchi lead kelganda paydo bo‘ladi</Empty> : (
        <div className="sites">
          {list.map(s => (
            <div key={s.id} className="site-card">
              <div className="site-top">
                <span className="site-key">{s.key.toUpperCase()}</span>
                <div className="site-t"><b>{s.name}</b>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.url.replace(/^https?:\/\//, '')}</a> : <span className="muted sm">manzil kiritilmagan</span>}</div>
                <button className="btn ghost sm" onClick={() => setEdit(s)}>Sozlash</button>
              </div>
              <div className="site-stats">
                <Link to={`/leads?site=${s.key}`}><b>{s.lead_count}</b> lead</Link>
                <span>{s.last_lead_at ? `oxirgisi: ${fmtTime(s.last_lead_at)}` : 'hali lead yo‘q'}</span>
              </div>
              <div className="site-fields">
                <span className="chip-f core">Ism</span><span className="chip-f core">Telefon</span>
                {s.fields.map(f => <span key={f.key} className={'chip-f' + (f.hidden ? ' off' : '') + (f.card ? ' card' : '')} title={f.card ? 'Kanban kartasida ko‘rinadi' : ''}>{f.label}</span>)}
              </div>
            </div>
          ))}
        </div>
      )}

      <section className="card-box connect">
        <h3>Yangi landing versiyasini ulash</h3>
        <ol>
          <li>Repoda <code>v2</code> papkasini nusxalang, masalan <code>v3</code> deb nomlang — dizayn va formani xohlagancha o‘zgartiring. Vercel’da u <code>sizning-sayt.uz/v3/</code> manzilda ochiladi.</li>
          <li>Sahifa oxirida ikkita skript bo‘lsin: <code>&lt;script src="/sozlamalar.js"&gt;&lt;/script&gt;</code> va <code>&lt;script src="/lead.js"&gt;&lt;/script&gt;</code></li>
          <li>Formaga <code>data-lead-form="nomi"</code> qo‘shing. Telefon maydoni <code>type="tel"</code> bo‘lsin, qolgan maydonlar (yosh, shahar …) — istalgancha. Har bir maydonning <code>name</code> si CRM dagi kalit, <code>&lt;label&gt;</code> matni esa nomi bo‘ladi.</li>
          <li><code>sozlamalar.js</code> da <code>crmManzili</code> — bitta joyda, barcha versiyalar uchun:</li>
        </ol>
        <code className="codeblock">crmManzili: '{endpoint}'</code>
      </section>

      {edit && <SiteForm site={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); bump(); }} />}
      {adding && <AddSite onClose={() => setAdding(false)} onSaved={() => { setAdding(false); bump(); }} />}
    </div>
  );
}

function SiteForm({ site, onClose, onSaved }) {
  const { toast } = useApp();
  const [v, setV] = useState({ name: site.name, url: site.url || '', fields: site.fields.map(f => ({ ...f })) });
  const setF = (i, patch) => setV(x => ({ ...x, fields: x.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) }));
  const moveF = (i, d) => setV(x => { const a = [...x.fields]; const j = i + d; if (j < 0 || j >= a.length) return x; [a[i], a[j]] = [a[j], a[i]]; return { ...x, fields: a }; });
  const [newKey, setNewKey] = useState('');

  const save = async () => {
    try { await api(`/sites/${site.id}`, { method: 'PUT', body: v }); toast('Saqlandi'); onSaved(); }
    catch (e) { toast(e.message, { type: 'err' }); }
  };
  const remove = async () => {
    if (!confirm(`${site.key} saytini o‘chirasizmi?`)) return;
    try { await api(`/sites/${site.id}`, { method: 'DELETE' }); toast('O‘chirildi'); onSaved(); }
    catch (e) { toast(e.message, { type: 'err' }); }
  };
  const addField = () => {
    const k = newKey.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    if (!k || v.fields.some(f => f.key === k)) return;
    setV(x => ({ ...x, fields: [...x.fields, { key: k, label: newKey.trim(), card: false, hidden: false }] }));
    setNewKey('');
  };

  return (
    <Modal wide title={`Sayt: ${site.key.toUpperCase()}`} onClose={onClose}
      footer={<>{site.lead_count === 0 && <button className="btn ghost danger-t" onClick={remove}>O‘chirish</button>}<span style={{ flex: 1 }} /><button className="btn ghost" onClick={onClose}>Bekor</button><button className="btn" onClick={save}>Saqlash</button></>}>
      <div className="stack">
        <div className="grid-2">
          <div className="stack"><label className="lbl">Nomi (CRM da ko‘rinadi)</label><input className="input" value={v.name} onChange={e => setV(x => ({ ...x, name: e.target.value }))} placeholder="Masalan: V2 — so‘rovnoma" /></div>
          <div className="stack"><label className="lbl">Manzili</label><input className="input" value={v.url} onChange={e => setV(x => ({ ...x, url: e.target.value }))} placeholder="https://ziyrak.uz/v2/" /></div>
        </div>
        <label className="lbl">Forma maydonlari</label>
        <p className="muted sm">Ism va telefon har doim bor. Quyidagilar formadan avtomatik qo‘shilgan — nomini o‘zgartiring, tartibini belgilang. <b>Kartada</b> — kanban kartasida ko‘rinadi (2–3 tasi yetarli). <b>Yashirish</b> — operatorlarga ko‘rinmaydi.</p>
        {v.fields.length === 0 && <p className="muted sm">Hali qo‘shimcha maydon kelmagan.</p>}
        <div className="fields-edit">
          {v.fields.map((f, i) => (
            <div key={f.key} className={'fe-row' + (f.hidden ? ' off' : '')}>
              <span className="fe-move">
                <button className="mini" disabled={i === 0} onClick={() => moveF(i, -1)} aria-label="Yuqoriga"><Icon name="up" size={14} /></button>
                <button className="mini" disabled={i === v.fields.length - 1} onClick={() => moveF(i, 1)} aria-label="Pastga"><Icon name="down" size={14} /></button>
              </span>
              <div className="fe-main">
                <input className="input sm" value={f.label} onChange={e => setF(i, { label: e.target.value })} aria-label={`${f.key} nomi`} />
                <code>{f.key}</code>
              </div>
              <label className="check sm"><input type="checkbox" checked={f.card} onChange={e => setF(i, { card: e.target.checked })} />Kartada</label>
              <label className="check sm"><input type="checkbox" checked={f.hidden} onChange={e => setF(i, { hidden: e.target.checked })} />Yashirish</label>
            </div>
          ))}
        </div>
        <div className="row">
          <input className="input sm" style={{ flex: 1 }} value={newKey} onChange={e => setNewKey(e.target.value)} placeholder="Qo‘lda maydon qo‘shish (masalan: manzil)" onKeyDown={e => e.key === 'Enter' && addField()} />
          <button className="btn ghost sm" onClick={addField}>Qo‘shish</button>
        </div>
      </div>
    </Modal>
  );
}

function AddSite({ onClose, onSaved }) {
  const { toast } = useApp();
  const [v, setV] = useState({ key: '', name: '', url: '' });
  const submit = async e => {
    e?.preventDefault();
    try { await api('/sites', { method: 'POST', body: v }); toast('Qo‘shildi'); onSaved(); }
    catch (e) { toast(e.message, { type: 'err' }); }
  };
  return (
    <Modal title="Yangi sayt" onClose={onClose} footer={<><button className="btn ghost" onClick={onClose}>Bekor</button><button className="btn" onClick={submit}>Qo‘shish</button></>}>
      <form className="stack" onSubmit={submit}>
        <label className="lbl">Kalit (landing papkasi nomi)</label>
        <input className="input" value={v.key} onChange={e => setV(x => ({ ...x, key: e.target.value }))} placeholder="v3" autoFocus />
        <label className="lbl">Nomi</label>
        <input className="input" value={v.name} onChange={e => setV(x => ({ ...x, name: e.target.value }))} placeholder="V3 — video landing" />
        <label className="lbl">Manzili</label>
        <input className="input" value={v.url} onChange={e => setV(x => ({ ...x, url: e.target.value }))} placeholder="https://ziyrak.uz/v3/" />
        <p className="muted sm">Qo‘shmasangiz ham bo‘ladi — saytdan birinchi lead kelganda o‘zi yaratiladi.</p>
        <button hidden />
      </form>
    </Modal>
  );
}
