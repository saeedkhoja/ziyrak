import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../App.jsx';
import { api, STATUSES, STATUS, FOREIGN, isForeign, addDays, startOfDay, fmtDate, dayLabel, fmtTime, fmtPhone, ago, leadFields, displayName, fmtSum, fmtSumShort, isSold } from '../lib.js';
import { Icon, StatusPill, Empty, Spinner, useMobile } from '../ui.jsx';
import { useRange } from '../useRange.jsx';

export default function Board() {
  const { user, version, changeStatus, operators } = useApp();
  const admin = user.role === 'admin';
  const mobile = useMobile();
  const [hint, setHint] = useState(() => localStorage.getItem('zr_swipehint') !== '0');
  const [sp, setSp] = useSearchParams();
  const { range, picker, dates, picked, pick, setDay } = useRange('today');
  // admin: qaysi operatorning kanbani (URL'da ?op= — sahifani yangilasa ham, havola bilan ham ochiladi)
  const op = admin ? sp.get('op') || '' : '';
  const setOp = v => { const s = new URLSearchParams(sp); if (v) s.set('op', v); else s.delete('op'); setSp(s, { replace: true }); };
  const opUser = op && op !== 'none' ? operators.find(o => String(o.id) === op) : null;
  const [data, setData] = useState(null);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState('yangi');

  const req = useRef(0); // davr tez almashtirilsa, kechikib kelgan eski javob yangisini bosib ketmasin
  const load = useCallback(() => {
    const n = ++req.current;
    api('/board', { query: { ...range, operator: op } }).then(d => { if (n === req.current) setData(d); }).catch(() => {});
  }, [range, op]);
  useEffect(() => { load(); }, [load, version]);
  // sahifa tunda ochiq qolsa, "Bugun" (va boshqa tayyor davrlar) yangi kunga o'tadi — yangi sotuvlar kechagi kunda qidirilmasin
  const today = useRef(+startOfDay(new Date()));
  useEffect(() => {
    const t = setInterval(() => {
      const was = today.current; today.current = +startOfDay(new Date());
      if (was !== today.current && picked) pick(picked); else load();
    }, 60000);
    return () => clearInterval(t);
  }, [load, picked, pick]);

  const setLocal = useCallback(u => setData(d => d && ({ ...d, items: d.items.map(x => (x.id === u.id ? { ...x, ...u } : x)) })), []);
  const move = useCallback((lead, to) => changeStatus(lead, to, setLocal), [changeStatus, setLocal]);
  const open = id => { const s = new URLSearchParams(sp); s.set('lead', id); setSp(s); };

  const cols = useMemo(() => {
    const term = q.trim().toLowerCase(), digits = term.replace(/\D/g, '');
    const list = (data?.items || []).filter(l => !term || displayName(l).toLowerCase().includes(term) || (digits && l.phone.includes(digits)) || Object.values(l.fields || {}).some(v => String(v).toLowerCase().includes(term)));
    // har ustunda oxirgi o'tgan lead eng tepada (holatga o'tgan vaqti bo'yicha, yangidan eskiga)
    const byMoved = (a, b) => (b.status_at || '').localeCompare(a.status_at || '') || b.id - a.id;
    const local = list.filter(l => !isForeign(l));
    return {
      ...Object.fromEntries(STATUSES.map(s => [s.key, local.filter(l => l.status === s.key).sort(byMoved)])),
      [FOREIGN.key]: list.filter(isForeign).sort(byMoved),
    };
  }, [data, q]);

  // boshqa davlat raqamlarini faqat admin ko'radi
  const columns = admin ? [...STATUSES, FOREIGN] : STATUSES;
  const cur = columns.find(s => s.key === tab) || STATUSES[0]; // telefonda ochiq turgan ustun

  // sarlavha: bitta kun, oraliq yoki hamma vaqt
  const dFrom = dates.from ? new Date(dates.from + 'T00:00') : null, dTo = dates.to ? new Date(dates.to + 'T00:00') : null;
  const oneDay = dFrom && dates.from === dates.to;
  const title = oneDay ? dayLabel(dFrom) : !dFrom && !dTo ? 'Hammasi' : `${dFrom ? dayLabel(dFrom) : '…'} — ${dTo ? dayLabel(dTo) : '…'}`;
  // shu davrning kassasi: ikki xil sotuv alohida, qo'shib yuborilmaydi
  const score = key => {
    const list = (data?.items || []).filter(l => l.status === key);
    return { n: list.length, sum: list.reduce((a, l) => a + (l.sale_amount || 0), 0) };
  };
  const plain = score('sotildi'), done = score('muvaffaqiyatli');
  // ustun ostidagi eslatmalar
  const notes = {
    qayta_aloqa: data?.later > 0 && <p className="muted center sm">+{data.later} ta qayta aloqa keyingi kunlarga belgilangan</p>,
    sotildi: data?.undelivered?.count > 0 && (
      <p className="muted center sm">Oldingi kunlarda {data.undelivered.count} ta yetkazilmagan sotuv bor. <button className="link sm" onClick={() => setDay(new Date(data.undelivered.oldest))}>Eng eskisini ko‘rish ({dayLabel(new Date(data.undelivered.oldest))})</button></p>
    ),
  };
  const openCount = (cols.yangi?.length || 0) + (cols.boglanildi?.length || 0) + (cols.qayta_aloqa?.length || 0);

  return (
    <div className="board-page">
      <header className="page-head board-head">
        <div className="daynav">
          <button className="icon-btn" onClick={() => setDay(addDays(dFrom || dTo || new Date(), -1))} aria-label="Oldingi kun"><Icon name="left" /></button>
          <div className="daynav-t"><b>{title}</b><span>{oneDay ? fmtDate(dFrom) : 'tanlangan davr'}</span></div>
          <button className="icon-btn" onClick={() => setDay(addDays(dTo || dFrom || new Date(), 1))} aria-label="Keyingi kun"><Icon name="right" /></button>
        </div>
        {picker}
        <div className="board-tools">
          <label className="search"><Icon name="search" size={16} /><input placeholder="Ism yoki telefon" value={q} onChange={e => setQ(e.target.value)} /></label>
          <div className="today-score" title="Tanlangan davrdagi sotuvlar">
            <span><b>{plain.n}</b> sotildi{plain.sum > 0 && ` · ${fmtSumShort(plain.sum)}`}</span>
            <span><b>{done.n}</b> muvaffaqiyatli{done.sum > 0 && ` · ${fmtSumShort(done.sum)}`}</span>
          </div>
        </div>
      </header>

      {admin && (
        <div className="op-switch" role="tablist" aria-label="Kimning kanbani">
          <button role="tab" aria-selected={!op} className={'op-chip' + (!op ? ' on' : '')} onClick={() => setOp('')}>Hammasi</button>
          <button role="tab" aria-selected={op === 'none'} className={'op-chip warn' + (op === 'none' ? ' on' : '')} onClick={() => setOp('none')}>Taqsimlanmagan</button>
          {operators.filter(o => o.active || String(o.id) === op).map(o => (
            <button key={o.id} role="tab" aria-selected={String(o.id) === op} className={'op-chip' + (String(o.id) === op ? ' on' : '') + (o.active ? '' : ' off')} onClick={() => setOp(String(o.id))}>
              <i className="avatar xs">{o.name.slice(0, 1).toUpperCase()}</i>{o.name}<span>{o.open_leads}</span>
            </button>
          ))}
        </div>
      )}
      {admin && opUser && (
        <div className="op-banner">
          <span><b>{opUser.name}</b> kanbani · {openCount} ta ochiq lead<em className="hide-mobile"> — kartalarni surib boshqarishingiz, lead ichida boshqa operatorga o‘tkazishingiz mumkin</em></span>
          <Link className="btn ghost sm" to={`/?op=${opUser.id}`}>Natijalari</Link>
        </div>
      )}

      {!data ? <Spinner /> : mobile ? (
        <div className="mboard">
          <div className="tabs" role="tablist">
            {columns.map(s => (
              <button key={s.key} role="tab" aria-selected={cur.key === s.key} className={'tab' + (cur.key === s.key ? ' on' : '')} style={{ '--c': s.color }} onClick={() => setTab(s.key)}>
                {s.label}<span>{cols[s.key].length}</span>
              </button>
            ))}
          </div>
          {cur.hint && <p className="col-hint m" style={{ '--c': cur.color }}>{cur.hint}</p>}
          {hint && (
            <p className="swipe-hint">
              <span>Kartani <b>o‘ngga</b> suring — keyingi holat, <b>chapga</b> — oldingi. Uzoqroq sursangiz bir nechta holat o‘tadi.</span>
              <button className="icon-btn" aria-label="Yashirish" onClick={() => { localStorage.setItem('zr_swipehint', '0'); setHint(false); }}><Icon name="x" size={16} /></button>
            </p>
          )}
          <div className="mlist">
            {cols[cur.key].map(l => <LeadCard key={l.id} lead={l} admin={admin} onOpen={() => open(l.id)} onMove={to => move(l, to)} />)}
            {!cols[cur.key].length && <Empty>{cur.key === 'yangi' ? 'Yangi lead yo‘q' : cur === FOREIGN ? 'Boshqa davlat raqami yo‘q' : 'Bu holatda lead yo‘q'}</Empty>}
            {notes[cur.key]}
          </div>
        </div>
      ) : (
        <div className="kanban">
          {columns.map(s => <Column key={s.key} s={s} items={cols[s.key]} admin={admin} note={notes[s.key]} onOpen={open} onMove={move} />)}
        </div>
      )}
    </div>
  );
}

function Column({ s, items, admin, note, onOpen, onMove }) {
  const [over, setOver] = useState(false);
  const locked = s === FOREIGN; // raqamga qarab o'zi to'ladi — qo'lda tashlab bo'lmaydi
  return (
    <section className={'col' + (over ? ' over' : '')} style={{ '--c': s.color }}
      onDragOver={e => { if (locked) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOver(true); }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
      onDrop={e => {
        if (locked) return;
        e.preventDefault(); setOver(false);
        try { const lead = JSON.parse(e.dataTransfer.getData('application/json')); if (lead.status !== s.key) onMove(lead, s.key); } catch { /* boshqa narsa tashlandi */ }
      }}>
      <h2 className="col-h"><i />{s.label}<span>{items.length}</span></h2>
      {s.hint && <p className="col-hint">{s.hint}</p>}
      <div className="col-body">
        {items.map(l => <LeadCard key={l.id} lead={l} admin={admin} desktop onOpen={() => onOpen(l.id)} onMove={to => onMove(l, to)} />)}
        {!items.length && <div className="col-empty">{locked ? 'Bunday raqam yo‘q' : 'Bu yerga sudrang'}</div>}
        {note}
      </div>
    </section>
  );
}

/* ---------- Lead kartasi: barmoq bilan surish (swipe) ---------- */
const TH = 64, STEP = 72;
function swipeTarget(status, dx) {
  const a = Math.abs(dx);
  if (a < TH) return null;
  const steps = Math.floor((a - TH) / STEP) + 1;
  const i = Math.max(0, Math.min(STATUSES.length - 1, STATUS[status].i + Math.sign(dx) * steps));
  return i === STATUS[status].i ? null : STATUSES[i].key;
}

function LeadCard({ lead, admin, desktop, onOpen, onMove }) {
  const { sites } = useApp();
  const extra = leadFields(lead, sites[lead.site]).filter(f => f.card).slice(0, 3);
  const [dx, setDx] = useState(0);
  const g = useRef(null);
  const swiped = useRef(false);
  const target = swipeTarget(lead.status, dx);
  const t = target && STATUS[target];
  const idx = STATUS[lead.status].i;

  const down = e => {
    if (e.pointerType === 'mouse' || e.target.closest('a,button')) return;
    g.current = { x: e.clientX, y: e.clientY, lock: null, id: e.pointerId };
  };
  const moveP = e => {
    const s = g.current; if (!s) return;
    const ddx = e.clientX - s.x, ddy = e.clientY - s.y;
    if (!s.lock) {
      if (Math.abs(ddx) > 10 && Math.abs(ddx) > Math.abs(ddy) * 1.2) { s.lock = 'x'; try { e.currentTarget.setPointerCapture(s.id); } catch { /* ignore */ } }
      else if (Math.abs(ddy) > 10) { g.current = null; return; }
    }
    if (s.lock === 'x') {
      // chegarada qarshilik
      const edge = (ddx < 0 && idx === 0) || (ddx > 0 && idx === STATUSES.length - 1);
      setDx(edge ? ddx / 4 : ddx);
    }
  };
  const up = () => {
    const s = g.current; g.current = null;
    if (s?.lock === 'x') {
      swiped.current = true; setTimeout(() => (swiped.current = false), 50);
      if (target) { navigator.vibrate?.(15); onMove(target); }
    }
    setDx(0);
  };

  const overdue = lead.status === 'qayta_aloqa' && lead.callback_at && new Date(lead.callback_at) < new Date();
  return (
    <div className="card-wrap">
      {dx !== 0 && (
        <div className={'swipe-bg ' + (dx > 0 ? 'r' : 'l')} style={{ '--c': t?.color || '#C9CED8' }}>
          <span>{t ? (dx > 0 ? `${t.label} →` : `← ${t.label}`) : dx > 0 ? 'Suring →' : '← Suring'}</span>
        </div>
      )}
      <article className={'lcard' + (dx ? ' dragging' : '')} style={{ transform: dx ? `translateX(${dx}px)` : undefined, '--c': STATUS[lead.status].color }}
        tabIndex={0} role="button" aria-label={`${displayName(lead)}, ${STATUS[lead.status].label}`}
        draggable={desktop}
        onDragStart={e => { e.dataTransfer.setData('application/json', JSON.stringify(lead)); e.dataTransfer.effectAllowed = 'move'; }}
        onPointerDown={down} onPointerMove={moveP} onPointerUp={up} onPointerCancel={up}
        onClick={() => !swiped.current && onOpen()}
        onKeyDown={e => {
          if (e.key === 'Enter') onOpen();
          if (e.key === 'ArrowRight' && idx < STATUSES.length - 1) onMove(STATUSES[idx + 1].key);
          if (e.key === 'ArrowLeft' && idx > 0) onMove(STATUSES[idx - 1].key);
        }}>
        <div className="lc-top">
          <b className={'lc-name' + (lead.name ? '' : ' noname')}>{displayName(lead)}</b>
          {lead.site && <span className="src site" title={sites[lead.site]?.name}>{lead.site.toUpperCase()}</span>}
          {lead.source && <span className="src">{lead.source}</span>}
        </div>
        <a className="lc-phone" href={`tel:${lead.phone}`} onClick={e => e.stopPropagation()}><Icon name="phone" size={14} />{fmtPhone(lead.phone)}</a>
        {isForeign(lead) && <div><StatusPill status={lead.status} small /></div>}
        {extra.length > 0 && <div className="lc-fields">{extra.map(f => <span key={f.key}><i>{f.label}:</i> {f.value}</span>)}</div>}
        {lead.status === 'qayta_aloqa' && lead.callback_at && (
          <div className={'lc-cb' + (overdue ? ' late' : '')}><Icon name="clock" size={14} />{fmtTime(lead.callback_at)}{overdue && ' · vaqti o‘tdi'}</div>
        )}
        {lead.callback_note && lead.status === 'qayta_aloqa' && <p className="lc-note">{lead.callback_note}</p>}
        {isSold(lead.status) && lead.sale_amount > 0 && <p className="lc-sum">{fmtSum(lead.sale_amount)}</p>}
        {isSold(lead.status) && lead.order_address && <p className="lc-addr"><Icon name="pin" size={13} />{lead.order_address}</p>}
        <div className="lc-foot">
          <span>{lead.status === 'yangi' ? ago(lead.created_at) : ago(lead.status_at)}</span>
          {admin && <span className="lc-op">{lead.operator_name || 'Taqsimlanmagan'}</span>}
          {desktop && (
            <span className="lc-arrows">
              <button className="mini" disabled={idx === 0} onClick={e => { e.stopPropagation(); onMove(STATUSES[idx - 1].key); }} aria-label="Oldingi holat"><Icon name="left" size={14} /></button>
              <button className="mini" disabled={idx === STATUSES.length - 1} onClick={e => { e.stopPropagation(); onMove(STATUSES[idx + 1].key); }} aria-label="Keyingi holat"><Icon name="right" size={14} /></button>
            </span>
          )}
        </div>
      </article>
    </div>
  );
}
