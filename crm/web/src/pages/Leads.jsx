import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from '../App.jsx';
import { api, getToken, STATUSES, FOREIGN, STATUS, fmtTime, fmtPhone, leadFields, displayName, fmtSum, isSold } from '../lib.js';
import { Icon, Modal, StatusPill, Spinner, Empty, useMobile } from '../ui.jsx';

export default function Leads() {
  const { version, bump, toast, operators, sites } = useApp();
  const [sp, setSp] = useSearchParams();
  const [f, setF] = useState(() => ({ q: '', status: '', operator: '', site: sp.get('site') || '', page: 1 }));
  const [data, setData] = useState(null);
  const [sel, setSel] = useState(new Set());
  const [target, setTarget] = useState('');
  const [adding, setAdding] = useState(false);
  const [dups, setDups] = useState(null);      // takroriy raqamlar
  const [showDups, setShowDups] = useState(false);
  const mobile = useMobile();
  const [showF, setShowF] = useState(false);
  const nF = ['site', 'status', 'operator'].filter(k => f[k]).length;

  useEffect(() => {
    const t = setTimeout(() => api('/leads', { query: { ...f, limit: 50 } }).then(setData).catch(e => toast(e.message, { type: 'err' })), f.q ? 250 : 0);
    return () => clearTimeout(t);
  }, [f, version, toast]);
  useEffect(() => setSel(new Set()), [f]);
  useEffect(() => { api('/leads/duplicates').then(setDups).catch(() => {}); }, [version]);

  const set = (k, v) => setF(x => ({ ...x, [k]: v, page: k === 'page' ? v : 1 }));
  const open = id => { const s = new URLSearchParams(sp); s.set('lead', id); setSp(s); };
  const toggle = id => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allOn = data?.items.length && data.items.every(l => sel.has(l.id));

  const assign = async () => {
    if (!sel.size) return;
    try { const r = await api('/leads/assign', { method: 'POST', body: { ids: [...sel], operator_id: target === 'none' ? null : +target } }); toast(`${r.count} ta lead biriktirildi` + (r.skipped_sales ? `. ${r.skipped_sales} ta sotilgan lead o‘z sotuvchisida qoldi` : '')); setSel(new Set()); bump(); }
    catch (e) { toast(e.message, { type: 'err' }); }
  };
  const distribute = async () => {
    try {
      const r = await api('/leads/distribute', { method: 'POST', body: { ids: [...sel] } });
      toast(r.result.length ? 'Taqsimlandi: ' + r.result.map(x => `${x.name} — ${x.count}`).join(', ') : 'Taqsimlanadigan lead yo‘q');
      setSel(new Set()); bump();
    } catch (e) { toast(e.message, { type: 'err' }); }
  };
  const exportCsv = async () => {
    const q = new URLSearchParams(Object.entries({ site: f.site, status: f.status }).filter(([, v]) => v));
    const res = await fetch('/api/export/leads?' + q, { headers: { Authorization: 'Bearer ' + getToken() } });
    if (!res.ok) return toast('Eksport bo‘lmadi', { type: 'err' });
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: `leadlar${f.site ? '-' + f.site : ''}.csv` });
    a.click(); URL.revokeObjectURL(url);
  };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <div className="page">
      <header className="page-head">
        <h1>Leadlar {data && <span className="muted">{data.total}</span>}</h1>
        <div className="row head-actions">
          {dups?.extra > 0 && <button className="btn ghost" onClick={() => setShowDups(true)} title="Bir xil raqamli leadlarni birlashtirish">
            <Icon name="copy" size={16} />Takrorlar<span className="badge">{dups.extra}</span>
          </button>}
          <button className="btn ghost" onClick={exportCsv} title="Excel’da ochiladigan CSV fayl"><Icon name="download" size={16} />Excel</button>
          <button className="btn ghost" onClick={distribute} title="Tanlanganlarni, hech narsa tanlanmagan bo‘lsa barcha taqsimlanmagan leadlarni operatorlarga teng bo‘ladi">
            <Icon name="split" size={16} />{mobile ? 'Teng bo‘lish' : sel.size ? `Tanlanganlarni teng bo‘lish (${sel.size})` : 'Taqsimlanmaganlarni teng bo‘lish'}
          </button>
          <button className="btn hide-mobile" onClick={() => setAdding(true)}><Icon name="plus" size={16} />Lead qo‘shish</button>
        </div>
      </header>

      <div className={'filters' + (showF ? ' open' : '')}>
        <div className="filters-top">
          <label className="search"><Icon name="search" size={16} /><input type="search" placeholder="Ism, telefon yoki ID" value={f.q} onChange={e => set('q', e.target.value)} /></label>
          <button className={'btn ghost filter-btn' + (nF ? ' on' : '')} onClick={() => setShowF(v => !v)} aria-expanded={showF}>
            <Icon name="filter" size={16} />Filtr{nF > 0 && <span className="badge">{nF}</span>}
          </button>
        </div>
        <select className="input sm" value={f.site} onChange={e => set('site', e.target.value)} aria-label="Sayt">
          <option value="">Barcha saytlar</option>
          {Object.values(sites).map(s => <option key={s.key} value={s.key}>{s.key.toUpperCase()}{s.name !== s.key.toUpperCase() ? ` — ${s.name}` : ''}</option>)}
        </select>
        <select className="input sm" value={f.status} onChange={e => set('status', e.target.value)} aria-label="Holat">
          <option value="">Barcha holatlar</option>
          {[...STATUSES, FOREIGN].map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <select className="input sm" value={f.operator} onChange={e => set('operator', e.target.value)} aria-label="Operator">
          <option value="">Barcha operatorlar</option>
          <option value="none">Taqsimlanmagan</option>
          {operators.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
        {nF > 0 && <button className="link sm clear-f" onClick={() => setF(x => ({ ...x, site: '', status: '', operator: '', page: 1 }))}>Tozalash</button>}
      </div>

      {sel.size > 0 && (
        <div className="bulk">
          <b>{sel.size} ta tanlandi</b>
          <select className="input sm" value={target} onChange={e => setTarget(e.target.value)} aria-label="Kimga biriktirish">
            <option value="">Operatorni tanlang…</option>
            {operators.filter(o => o.active).map(o => <option key={o.id} value={o.id}>{o.name} ({o.open_leads} ochiq)</option>)}
            <option value="none">— Biriktirishni olib tashlash —</option>
          </select>
          <button className="btn sm" disabled={!target} onClick={assign}>Biriktirish</button>
          {mobile && <button className="btn sm" onClick={distribute}>Teng bo‘lish</button>}
          <button className="link sm" onClick={() => setSel(new Set())}>Bekor</button>
        </div>
      )}

      {!data ? <Spinner /> : !data.items.length ? <Empty>Lead topilmadi</Empty> : mobile ? (
        <>
          <label className="sel-all">
            <input type="checkbox" checked={!!allOn} onChange={() => setSel(allOn ? new Set() : new Set(data.items.map(l => l.id)))} />
            Shu sahifadagilarni tanlash
          </label>
          <ul className="lead-list">
            {data.items.map(l => (
              <li key={l.id} className={'lrow' + (sel.has(l.id) ? ' sel' : '')} style={{ '--c': STATUS[l.status]?.color }}>
                <label className="lrow-chk" aria-label={`${displayName(l)} tanlash`}>
                  <input type="checkbox" checked={sel.has(l.id)} onChange={() => toggle(l.id)} />
                </label>
                <button className="lrow-main" onClick={() => open(l.id)}>
                  <span className="lrow-top">
                    <b className={l.name ? '' : 'noname'}>{displayName(l)}</b>
                    <span className="muted sm nowrap">{fmtTime(l.created_at)}</span>
                  </span>
                  <span className="lrow-phone">{fmtPhone(l.phone)}</span>
                  {leadFields(l, sites[l.site]).slice(0, 2).map(x => <span key={x.key} className="ans"><i>{x.label}:</i> {x.value}</span>)}
                  <span className="lrow-foot">
                    <StatusPill status={l.status} small />
                    {l.site && <span className="src site">{l.site.toUpperCase()}</span>}
                    {l.operator_name ? <span className="lc-op">{l.operator_name}</span> : <span className="tag-warn">Taqsimlanmagan</span>}
                  </span>
                  {l.status === 'qayta_aloqa' && l.callback_at && <span className="muted sm">⏰ {fmtTime(l.callback_at)}</span>}
                  {isSold(l.status) && l.sale_amount > 0 && <span className="lc-sum">{fmtSum(l.sale_amount)}</span>}
                  {isSold(l.status) && l.order_address && <span className="lc-addr"><Icon name="pin" size={13} />{l.order_address}</span>}
                </button>
                <a className="lrow-call" href={`tel:${l.phone}`} aria-label={`${fmtPhone(l.phone)} raqamiga qo‘ng‘iroq`}><Icon name="phone" size={18} /></a>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="table-wrap card-box flush">
          <table className="tbl leads-tbl">
            <thead><tr>
              <th className="chk"><input type="checkbox" checked={!!allOn} onChange={() => setSel(allOn ? new Set() : new Set(data.items.map(l => l.id)))} aria-label="Hammasini tanlash" /></th>
              <th>Mijoz</th><th>Ariza</th><th>Holat</th><th>Operator</th><th>Manba</th><th>Kelgan</th>
            </tr></thead>
            <tbody>
              {data.items.map(l => (
                <tr key={l.id} className={sel.has(l.id) ? 'sel' : ''} onClick={() => open(l.id)}>
                  <td className="chk" onClick={e => e.stopPropagation()}><input type="checkbox" checked={sel.has(l.id)} onChange={() => toggle(l.id)} aria-label={`${l.name} tanlash`} /></td>
                  <td><b className={l.name ? '' : 'noname'}>{displayName(l)}</b><div className="muted sm">{fmtPhone(l.phone)}</div></td>
                  <td className="ans-cell">
                    {l.site && <span className="src site">{l.site.toUpperCase()}</span>}
                    {leadFields(l, sites[l.site]).slice(0, 3).map(x => <span key={x.key} className="ans"><i>{x.label}:</i> {x.value}</span>)}
                  </td>
                  <td><StatusPill status={l.status} />{l.status === 'qayta_aloqa' && l.callback_at && <div className="muted sm">⏰ {fmtTime(l.callback_at)}</div>}
                    {isSold(l.status) && l.sale_amount > 0 && <div className="lc-sum">{fmtSum(l.sale_amount)}</div>}
                    {isSold(l.status) && l.order_address && <div className="lc-addr">{l.order_address}</div>}</td>
                  <td>{l.operator_name || <span className="tag-warn">Taqsimlanmagan</span>}</td>
                  <td>{l.source}</td>
                  <td className="nowrap">{fmtTime(l.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <div className="pager">
          <button className="btn ghost sm" disabled={f.page <= 1} onClick={() => set('page', f.page - 1)}>‹ Oldingi</button>
          <span>{f.page} / {pages}</span>
          <button className="btn ghost sm" disabled={f.page >= pages} onClick={() => set('page', f.page + 1)}>Keyingi ›</button>
        </div>
      )}
      {mobile && !sel.size && <button className="fab" onClick={() => setAdding(true)} aria-label="Lead qo‘shish"><Icon name="plus" size={24} /></button>}
      {adding && <AddLead onClose={() => setAdding(false)} onOpen={id => { setAdding(false); open(id); }} />}
      {showDups && dups && <Duplicates data={dups} onClose={() => setShowDups(false)} />}
    </div>
  );
}

/* Takroriy raqamlar: nima qolishi va nima birlashtirilishi oldindan ko'rsatiladi */
function Duplicates({ data, onClose }) {
  const { bump, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const { groups, extra } = data;
  const merge = async list => {
    const n = list.reduce((a, g) => a + g.remove.length, 0);
    if (!confirm(`${n} ta takroriy lead asosiy leadga birlashtirilib, ro‘yxatdan o‘chiriladi. Davom etasizmi?`)) return;
    setBusy(true);
    try {
      const r = await api('/leads/duplicates/merge', { method: 'POST', body: { phones: list.map(g => g.phone) } });
      toast(`${r.removed} ta takroriy lead tozalandi`);
      bump();
      if (list.length === groups.length) onClose();
    } catch (e) { toast(e.message, { type: 'err' }); }
    setBusy(false);
  };
  const row = (l, tag) => (
    <div key={l.id} className={'dup-row' + (tag === 'Birlashadi' ? ' off' : '')}>
      <span className="dup-tag">{tag}</span>
      <b>{displayName(l)}</b><StatusPill status={l.status} small />
      <span className="muted sm">#{l.id} · {fmtTime(l.created_at)}{l.operator_name ? ` · ${l.operator_name}` : ''}</span>
    </div>
  );
  return (
    <Modal wide title={`Takroriy raqamlar: ${groups.length} ta`} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Yopish</button><button className="btn" disabled={busy || !groups.length} onClick={() => merge(groups)}>Hammasini tozalash ({extra})</button></>}>
      <p className="muted sm">Har bir raqamdan bitta lead qoladi. Takrorlarning tarixi va izohlari unga ko‘chadi. Sotuvlar o‘chirilmaydi.</p>
      {!groups.length && <Empty>Takroriy raqam yo‘q</Empty>}
      {groups.map(g => (
        <div key={g.phone} className="dup-group">
          <div className="dup-head"><b>{fmtPhone(g.phone)}</b><button className="btn ghost sm" disabled={busy} onClick={() => merge([g])}>Tozalash</button></div>
          {row(g.keep, 'Qoladi')}
          {g.sales.map(l => row(l, 'Qoladi'))}
          {g.remove.map(l => row(l, 'Birlashadi'))}
        </div>
      ))}
    </Modal>
  );
}

function AddLead({ onClose, onOpen }) {
  const { operators, bump, toast, sites } = useApp();
  const [v, setV] = useState({ name: '', phone: '+998 ', operator_id: '', source: '', note: '', site: 'qolda', fields: {} });
  const siteFields = (sites[v.site]?.fields || []).filter(x => !x.hidden);
  const [err, setErr] = useState('');
  const [dupId, setDupId] = useState(null);
  const submit = async e => {
    e?.preventDefault();
    setErr(''); setDupId(null);
    try { await api('/leads', { method: 'POST', body: v }); bump(); toast('Lead qo‘shildi'); onClose(); }
    catch (e) { setErr(e.message); setDupId(e.data?.lead_id || null); }
  };
  const ch = k => e => setV(x => ({ ...x, [k]: e.target.value }));
  return (
    <Modal title="Yangi lead" onClose={onClose} footer={<><button className="btn ghost" onClick={onClose}>Bekor</button><button className="btn" onClick={submit}>Qo‘shish</button></>}>
      <form className="stack" onSubmit={submit}>
        <label className="lbl">Ism familiya</label><input className="input" value={v.name} onChange={ch('name')} autoFocus />
        <label className="lbl">Telefon</label><input className="input" type="tel" value={v.phone} onChange={ch('phone')} />
        <label className="lbl">Sayt / forma</label>
        <select className="input" value={v.site} onChange={e => setV(x => ({ ...x, site: e.target.value, fields: {} }))}>
          <option value="qolda">Qo‘lda kiritilgan</option>
          {Object.values(sites).filter(s => s.key !== 'qolda').map(s => <option key={s.key} value={s.key}>{s.key.toUpperCase()} — {s.name}</option>)}
        </select>
        {siteFields.map(sf => (
          <div className="stack" key={sf.key}>
            <label className="lbl">{sf.label}</label>
            <input className="input" value={v.fields[sf.key] || ''} onChange={e => setV(x => ({ ...x, fields: { ...x.fields, [sf.key]: e.target.value } }))} />
          </div>
        ))}
        <label className="lbl">Operator</label>
        <select className="input" value={v.operator_id} onChange={ch('operator_id')}>
          <option value="">— Keyin taqsimlanadi —</option>
          {operators.filter(o => o.active).map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
        <label className="lbl">Manba</label><input className="input" placeholder="Masalan: qo‘ng‘iroq, Instagram direct" value={v.source} onChange={ch('source')} />
        <label className="lbl">Izoh</label><textarea className="input" rows={2} value={v.note} onChange={ch('note')} />
        {err && <p className="err">{err}{dupId && <> <button type="button" className="link sm" onClick={() => onOpen(dupId)}>Leadni ochish</button></>}</p>}
        <button hidden />
      </form>
    </Modal>
  );
}
