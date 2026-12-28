import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from './App.jsx';
import { api, STATUSES, STATUS, fmtTime, fmtPhone, leadFields, displayName, fmtSum, isSold } from './lib.js';
import { Icon, StatusPill, Spinner } from './ui.jsx';

const META_LABELS = {
  utm_source: 'UTM source', utm_medium: 'UTM medium', utm_campaign: 'Kampaniya', utm_content: 'UTM content', utm_term: 'UTM term',
  fbclid: 'Facebook click ID', gclid: 'Google click ID', ttclid: 'TikTok click ID',
  qayerdan_bosildi: 'Qaysi tugma', qurilma: 'Qurilma', brauzer: 'Ilova', saytda_soniya: 'Saytda (soniya)', referrer: 'Qayerdan kelgan',
  landing: 'Kirgan sahifa', first_visit: 'Birinchi tashrif', sahifa: 'Forma sahifasi', paket: 'Mahsulot', narx: 'Narx', til: 'Til', ekran: 'Ekran', izoh: 'Izoh', turi: 'Turi',
};
const META_SKIP = new Set(['id', 'vaqt', 'jami', 'soni']);

export default function LeadDrawer({ id, onClose }) {
  const { user, version, bump, changeStatus, toast, operators, sites } = useApp();
  const admin = user.role === 'admin';
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [text, setText] = useState('');
  const [edit, setEdit] = useState(null);
  const [showTech, setShowTech] = useState(false);

  const load = useCallback(() => {
    api(`/leads/${id}`).then(d => { setData(d); setErr(''); }).catch(e => setErr(e.message));
  }, [id]);
  useEffect(() => { load(); }, [load, version]);
  useEffect(() => {
    const k = e => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);

  const lead = data?.lead;
  const site = lead && sites[lead.site];
  const fields = lead ? leadFields(lead, site, { includeHidden: admin }) : [];

  const addComment = async e => {
    e.preventDefault();
    if (!text.trim()) return;
    try { await api(`/leads/${id}/comments`, { method: 'POST', body: { text } }); setText(''); load(); }
    catch (e) { toast(e.message, { type: 'err' }); }
  };
  const assign = async opId => {
    const sale = isSold(lead.status);
    const to = operators.find(o => String(o.id) === opId)?.name || 'operatorsiz';
    if (sale && !confirm(`Bu sotuv ${lead.operator_name || 'operatorsiz'} hisobidan ${to} hisobiga o‘tadi (oylik va reyting ham). Davom etasizmi?`)) return;
    try { await api('/leads/assign', { method: 'POST', body: { ids: [id], operator_id: opId || null, change_seller: sale } }); bump(); toast('Biriktirildi'); }
    catch (e) { toast(e.message, { type: 'err' }); }
  };
  const startEdit = () => {
    const f = { ...lead.fields };
    for (const sf of site?.fields || []) if (!(sf.key in f)) f[sf.key] = '';
    setEdit({ name: lead.name, phone: lead.phone, fields: f });
  };
  const save = async () => {
    try { await api(`/leads/${id}`, { method: 'PATCH', body: edit }); setEdit(null); bump(); toast('Saqlandi'); }
    catch (e) { toast(e.message, { type: 'err' }); }
  };
  const remove = async () => {
    if (!confirm(`${displayName(lead)} — leadni butunlay o‘chirasizmi? Tarixi ham o‘chadi, qaytarib bo‘lmaydi.`)) return;
    await api(`/leads/${id}`, { method: 'DELETE' }); bump(); onClose(); toast('Lead o‘chirildi');
  };
  const labelOf = k => site?.fields.find(f => f.key === k)?.label || k;
  const metaRows = lead ? Object.entries(lead.meta || {}).filter(([k, v]) => v && !META_SKIP.has(k)) : [];

  return (
    <div className="drawer-ov" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Lead">
        <div className="drawer-head">
          <button className="icon-btn" onClick={onClose} aria-label="Yopish"><Icon name="x" /></button>
          <span className="muted">Lead #{id}{lead?.site && <> · <span className="src site">{lead.site.toUpperCase()}</span> {site?.name !== lead.site.toUpperCase() ? site?.name : ''}</>}</span>
          {admin && lead && <button className="icon-btn danger" onClick={remove} title="O‘chirish" aria-label="O‘chirish"><Icon name="trash" /></button>}
        </div>
        {err ? <p className="err pad">{err}</p> : !lead ? <Spinner /> : (
          <div className="drawer-body">
            {edit ? (
              <div className="sect stack">
                <h4>Tahrirlash</h4>
                <label className="lbl">Ism</label>
                <input className="input" value={edit.name} onChange={e => setEdit(v => ({ ...v, name: e.target.value }))} />
                <label className="lbl">Telefon</label>
                <input className="input" value={edit.phone} onChange={e => setEdit(v => ({ ...v, phone: e.target.value }))} />
                {Object.keys(edit.fields).map(k => (
                  <div key={k} className="stack">
                    <label className="lbl">{labelOf(k)}</label>
                    <input className="input" value={edit.fields[k]} onChange={e => setEdit(v => ({ ...v, fields: { ...v.fields, [k]: e.target.value } }))} />
                  </div>
                ))}
                <div className="row"><button className="btn sm" onClick={save}>Saqlash</button><button className="btn ghost sm" onClick={() => setEdit(null)}>Bekor</button></div>
              </div>
            ) : (
              <div className="lead-hero">
                <h2 className={lead.name ? '' : 'noname'}>{displayName(lead)}</h2>
                <button className="link sm" onClick={startEdit}>Tahrirlash</button>
                <div className="call-row">
                  <a className="btn" href={`tel:${lead.phone}`}><Icon name="phone" size={16} />{fmtPhone(lead.phone)}</a>
                  <a className="btn ghost" href={`https://t.me/+${lead.phone.replace(/\D/g, '')}`} target="_blank" rel="noreferrer"><Icon name="tg" size={16} />Telegram</a>
                </div>
                {fields.length > 0 && (
                  <dl className="kv answers">
                    {fields.map(f => <KV key={f.key} k={f.label} v={f.value} />)}
                  </dl>
                )}
              </div>
            )}

            <div className="sect">
              <h4>Holat</h4>
              <div className="status-grid">
                {STATUSES.map(s => (
                  <button key={s.key} className={'st-btn' + (lead.status === s.key ? ' on' : '')} style={{ '--c': s.color }}
                    onClick={() => changeStatus(lead, s.key, () => load())}>{s.label}</button>
                ))}
              </div>
              {lead.status === 'qayta_aloqa' && (
                <div className={'cb-box' + (new Date(lead.callback_at) < new Date() ? ' late' : '')}>
                  <Icon name="clock" size={16} />
                  <div><b>{fmtTime(lead.callback_at)}</b>{lead.callback_note && <p>{lead.callback_note}</p>}</div>
                  <button className="link sm" onClick={() => changeStatus(lead, 'qayta_aloqa', () => load())}>Vaqtni o‘zgartirish</button>
                </div>
              )}
              {lead.order_address && (
                <div className={'order-box' + (isSold(lead.status) ? '' : ' old')}>
                  <Icon name="pin" size={16} />
                  <div>
                    {lead.sale_amount > 0 && <><b>Sotuv summasi</b><p className="order-sum">{fmtSum(lead.sale_amount)}</p></>}
                    <b>Buyurtma manzili</b><p>{lead.order_address}</p>
                  </div>
                  {isSold(lead.status) && <button className="link sm" onClick={() => changeStatus(lead, lead.status, () => load())}>O‘zgartirish</button>}
                </div>
              )}
            </div>

            <div className="sect">
              <h4>Ma’lumot</h4>
              <dl className="kv">
                <dt>{isSold(lead.status) ? 'Sotuvchi' : 'Operator'}</dt>
                <dd>{admin ? (
                  <select className="input sm" value={lead.assigned_to || ''} onChange={e => assign(e.target.value)}>
                    <option value="">— Taqsimlanmagan —</option>
                    {operators.filter(o => o.active || o.id === lead.assigned_to).map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                ) : lead.operator_name}</dd>
                <dt>Kelgan vaqti</dt><dd>{fmtTime(lead.created_at)}</dd>
                <dt>Sayt</dt><dd>{site?.name || lead.site || '—'}{lead.form ? ` · ${lead.form}` : ''}</dd>
                <dt>Manba</dt><dd>{lead.source || '—'}</dd>
                {lead.meta?.utm_campaign && <><dt>Kampaniya</dt><dd>{lead.meta.utm_campaign}</dd></>}
              </dl>
              {metaRows.length > 0 && <button className="link sm tech-toggle" onClick={() => setShowTech(v => !v)}>{showTech ? 'Texnik ma’lumotni yashirish' : 'Texnik ma’lumot (UTM, qurilma …)'}</button>}
              {showTech && <dl className="kv tech">{metaRows.map(([k, v]) => <KV key={k} k={META_LABELS[k] || k} v={v} />)}</dl>}
              {data.duplicates.length > 0 && (
                <div className="dups">
                  <b>Bu raqamdan yana {data.duplicates.length} ta ariza bor:</b>
                  {data.duplicates.map(d => <div key={d.id}><Link to={`?lead=${d.id}`}>{displayName(d)}</Link> · {fmtTime(d.created_at)} · <StatusPill status={d.status} small />{d.operator_name ? ` · ${d.operator_name}` : ''}</div>)}
                </div>
              )}
            </div>

            <div className="sect">
              <h4>Tarix va izohlar</h4>
              <form className="comment-form" onSubmit={addComment}>
                <input className="input" placeholder="Izoh qoldiring…" value={text} onChange={e => setText(e.target.value)} />
                <button className="btn sm" aria-label="Yuborish"><Icon name="send" size={16} /></button>
              </form>
              <ol className="timeline">
                {data.events.map(ev => <EventItem key={ev.id} ev={ev} />)}
              </ol>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}

const KV = ({ k, v }) => <><dt>{k}</dt><dd className="break">{v}</dd></>;

export function EventItem({ ev, showLead }) {
  const who = ev.user_name || 'Tizim';
  let body;
  if (ev.type === 'created') body = <>Lead keldi{ev.text ? ` — ${ev.text}` : ''}</>;
  else if (ev.type === 'assigned') body = <>Biriktirildi: <b>{ev.text}</b></>;
  else if (ev.type === 'status') body = <>
    {ev.from_status && ev.from_status !== ev.to_status ? <><StatusPill status={ev.from_status} small /> → </> : null}
    <StatusPill status={ev.to_status} small />
    {ev.callback_at && <span className="ev-cb"> ⏰ {fmtTime(ev.callback_at)}</span>}
    {ev.text && <q>{ev.text}</q>}
  </>;
  else body = <q>{ev.text}</q>;
  return (
    <li className={'ev ' + ev.type} style={{ '--c': STATUS[ev.to_status]?.color || '#9AA3B5' }}>
      <div className="ev-meta"><b>{who}</b> · {fmtTime(ev.at)}{showLead && <> · <Link to={`?lead=${ev.lead_id}`}>{ev.lead_name || ev.lead_phone}</Link></>}</div>
      <div className="ev-body">{body}</div>
    </li>
  );
}
