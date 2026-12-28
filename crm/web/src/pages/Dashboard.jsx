import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../App.jsx';
import { api, STATUSES, addDays, toLocalInput, pct, fmtSum, fmtSumShort, fmtNum, ago, displayName, fmtTime, download, STATUS } from '../lib.js';
import { Icon, Spinner } from '../ui.jsx';
import Ranking from '../Ranking.jsx';

const RANGES = [['today', 'Bugun'], ['7', '7 kun'], ['30', '30 kun'], ['month', 'Shu oy'], ['all', 'Hammasi']];
const ymd = d => toLocalInput(d).slice(0, 10);
// tayyor davr → { from, to } (YYYY-MM-DD, ikkala kun ham kiradi)
function preset(r) {
  const t = new Date();
  if (r === 'all') return { from: '', to: '' };
  if (r === 'month') return { from: ymd(new Date(t.getFullYear(), t.getMonth(), 1)), to: ymd(t) };
  return { from: ymd(addDays(t, r === 'today' ? 0 : -(+r - 1))), to: ymd(t) };
}
const rangeOf = ({ from, to }) => ({
  from: from ? new Date(from + 'T00:00').toISOString() : undefined,
  to: to ? addDays(new Date(to + 'T00:00'), 1).toISOString() : undefined,
});

export default function Dashboard() {
  const { user, version, toast, bump, operators } = useApp();
  const admin = user.role === 'admin';
  const [sp, setSp] = useSearchParams();
  const op = admin ? sp.get('op') || '' : ''; // admin: bitta operator natijalari
  const opUser = op ? operators.find(o => String(o.id) === op) : null;
  const setOp = v => { const x = new URLSearchParams(sp); if (v) x.set('op', v); else x.delete('op'); setSp(x, { replace: true }); };
  const open = id => { const x = new URLSearchParams(sp); x.set('lead', id); setSp(x); };
  const [picked, setPicked] = useState('month'); // tayyor davr yoki null (sana qo'lda tanlangan)
  const [dates, setDates] = useState(() => preset('month'));
  const { from, to } = dates;
  const range = useMemo(() => rangeOf({ from, to }), [from, to]);
  const pick = k => { setPicked(k); setDates(preset(k)); };
  // boshlanish tugashdan keyin bo'lib qolsa, ikkinchisi ham shu kunga suriladi
  const setDate = (k, v) => {
    setPicked(null);
    setDates(d => { const n = { ...d, [k]: v }; if (n.from && n.to && n.from > n.to) n[k === 'from' ? 'to' : 'from'] = v; return n; });
  };
  const [s, setS] = useState(null);

  useEffect(() => {
    let stop = false;
    const load = quiet => api('/stats', { query: { ...range, operator: op } })
      .then(d => { if (!stop) setS(d); })
      .catch(e => { if (!stop && !quiet) toast(e.message, { type: 'err' }); });
    load();
    const t = setInterval(() => load(true), 60000); // boshqa operatorlarning sotuvlari ham reytingda yangilanib tursin
    return () => { stop = true; clearInterval(t); };
  }, [range, op, version, toast]);

  const sold = s ? (s.byStatus.sotildi || 0) + (s.byStatus.muvaffaqiyatli || 0) : 0;
  const [dl, setDl] = useState(false);
  const downloadDelivered = async () => {
    setDl(true);
    try { await download('/export/delivered', { ...range, operator: op }, 'muvaffaqiyatli-sotuvlar.xlsx'); }
    catch (e) { toast(e.message, { type: 'err' }); }
    finally { setDl(false); }
  };

  const distribute = async () => {
    try {
      const r = await api('/leads/distribute', { method: 'POST', body: {} });
      toast(r.result.length ? 'Taqsimlandi: ' + r.result.map(x => `${x.name} — ${x.count}`).join(', ') : 'Taqsimlanmagan lead yo‘q');
      bump();
    } catch (e) { toast(e.message, { type: 'err' }); }
  };

  return (
    <div className="page">
      <header className="page-head">
        <h1>{!admin ? 'Natijalarim' : opUser ? opUser.name : 'Dashboard'}</h1>
        {admin && (
          <div className="dash-op">
            <select className="input sm" value={op} onChange={e => setOp(e.target.value)} aria-label="Operator">
              <option value="">Barcha operatorlar</option>
              {operators.map(o => <option key={o.id} value={o.id}>{o.name}{o.active ? '' : ' (o‘chirilgan)'}</option>)}
            </select>
            {opUser && <Link className="btn ghost sm" to={`/board?op=${opUser.id}`}>Kanbanini ochish</Link>}
          </div>
        )}
        <div className="dash-range">
          <div className="seg sm">
            {RANGES.map(([k, l]) => <button key={k} className={picked === k ? 'on' : ''} aria-pressed={picked === k} onClick={() => pick(k)}>{l}</button>)}
          </div>
          <div className="dates">
            <input className="input sm" type="date" aria-label="Qaysi sanadan" value={from} onChange={e => setDate('from', e.target.value)} />
            <span>—</span>
            <input className="input sm" type="date" aria-label="Qaysi sanagacha" value={to} onChange={e => setDate('to', e.target.value)} />
          </div>
        </div>
      </header>
      {!s ? <Spinner /> : <>
        <div className="tiles">
          <div className="tile money" title={fmtSum(s.sales.revenue)}>
            <span>Jami sotuv</span><b>{fmtSumShort(s.sales.revenue)}<small>so‘m</small></b>
            <em>{s.sales.count} ta sotuv{s.sales.no_amount > 0 ? ` · ${s.sales.no_amount} tasida summa yo‘q` : ''}</em>
          </div>
          <div className="tile success" title={fmtSum(s.delivered.revenue)}>
            <span>Muvaffaqiyatli sotuv</span><b>{fmtSumShort(s.delivered.revenue)}<small>so‘m</small></b>
            <em>{s.delivered.count} ta yetkazildi</em>
          </div>
          <div className="tile transit" title={fmtSum(s.plain.revenue)}>
            <span>Oddiy sotuv (hali yetkazilmagan)</span><b>{fmtSumShort(s.plain.revenue)}<small>so‘m</small></b>
            <em>{s.plain.count} ta sotildi, yo‘lda</em>
          </div>
          <div className="tile" title={fmtSum(s.sales.count ? s.sales.revenue / s.sales.count : 0)}>
            <span>O‘rtacha chek</span><b>{fmtSumShort(s.sales.count ? s.sales.revenue / s.sales.count : 0)}<small>so‘m</small></b>
            <em>bir sotuvga</em>
          </div>
          <div className="tile"><span>Jami leadlar</span><b>{s.total}</b><em>sotildi {sold} · konversiya {pct(sold, s.total)}%</em></div>
          {admin && !op ? (
            <div className={'tile' + (s.unassigned ? ' warn' : '')}>
              <span>Taqsimlanmagan</span><b>{s.unassigned}</b>
              {s.unassigned > 0 && <button className="btn sm" onClick={distribute}>Operatorlarga teng bo‘lish</button>}
            </div>
          ) : (
            <div className={'tile' + (s.overdue ? ' bad' : '')}><span>Muddati o‘tgan qayta aloqa</span><b>{s.overdue}</b></div>
          )}
        </div>
        <p className="muted sm" style={{ margin: '-8px 0 14px' }}>Muvaffaqiyatli sotuv — yetkazilgan kun bo‘yicha, oddiy sotuv — sotilgan kun bo‘yicha. Oddiy sotuv yetkazilgach muvaffaqiyatliga o‘tadi, shuning uchun har bir sotuv bir marta sanaladi. Leadlar — kelgan kun bo‘yicha.</p>

        <Ranking list={s.ranking} meId={admin ? +op : user.id} self={!admin} />

        <section className="card-box delivered-box">
          <div className="box-head">
            <div>
              <h3>Muvaffaqiyatli sotuvlar</h3>
              <p className="muted sm">Mijozga yetkazilgan va sotuv bo‘lgan buyurtmalar — kuryerdan pul yig‘ish uchun Excel’ni yuklab oling.</p>
            </div>
            <button className="btn success" onClick={downloadDelivered} disabled={dl || !s.delivered.count}>
              <Icon name="download" size={16} />{dl ? 'Tayyorlanmoqda…' : 'Excel yuklab olish'}
            </button>
          </div>
          {s.deliveredList.length ? <>
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>Yetkazildi</th><th>Mijoz</th><th>Manzil</th>{admin && !op && <th>Operator</th>}<th className="num">Summa</th></tr></thead>
                <tbody>
                  {s.deliveredList.map(x => (
                    <tr key={x.id} className="click" onClick={() => open(x.id)}>
                      <td className="nowrap">{fmtTime(x.delivered_at)}</td>
                      <td><b>{displayName(x)}</b><div className="muted sm">{x.phone}</div></td>
                      <td className="addr-cell">{x.order_address}</td>
                      {admin && !op && <td>{x.operator_name || '—'}</td>}
                      <td className="num"><b>{fmtNum(x.sale_amount)}</b></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><td colSpan={admin && !op ? 4 : 3}>Jami: {s.delivered.count} ta{s.delivered.count > s.deliveredList.length ? ` (oxirgi ${s.deliveredList.length} tasi ko‘rsatildi, hammasi Excel’da)` : ''}</td><td className="num"><b>{fmtSum(s.delivered.revenue)}</b></td></tr></tfoot>
              </table>
            </div>
          </> : <p className="muted">Bu davrda muvaffaqiyatli sotuv yo‘q. Kanbanda “Sotildi”dan “Muvaffaqiyatli sotuv”ga o‘tkazilgan buyurtmalar shu yerda chiqadi.</p>}
        </section>

        {s.dailySales.length > 0 && (
          <div className="grid2">
            <section className="card-box">
              <h3>Kunlar bo‘yicha tushum</h3>
              <DailyBars daily={s.dailySales} value="revenue" money />
            </section>
            <section className="card-box">
              <h3>Oxirgi sotuvlar</h3>
              <ul className="sale-list">
                {s.recentSales.map(x => (
                  <li key={x.id}>
                    <button className="sl-main" onClick={() => open(x.id)}>
                      <b>{displayName(x)}</b>
                      <span><i className="dot" style={{ '--c': STATUS[x.status]?.color }} />{STATUS[x.status]?.label} · {ago(x.sale_at)}{admin && x.operator_name ? ' · ' + x.operator_name : ''}{x.site ? ' · ' + String(x.site).toUpperCase() : ''}</span>
                    </button>
                    <span className="sl-sum">{x.sale_amount ? fmtSum(x.sale_amount) : '—'}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}

        <section className="card-box">
          <h3>Holatlar bo‘yicha</h3>
          <StatusBar byStatus={s.byStatus} total={s.total} />
        </section>

        {admin && !op && s.operators.length > 0 && (
          <section className="card-box">
            <h3>Operatorlar bo‘yicha sotuvlar</h3>
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>Operator</th><th className="num">Muvaffaqiyatli</th><th className="num">Summa</th><th className="num">Oddiy</th><th className="num">Summa</th><th className="num">Jami</th><th className="num">Jami summa</th></tr></thead>
                <tbody>
                  {withoutSeller(s).map(o => (
                    <tr key={o.id} className={o.active ? '' : 'dim'}>
                      <td>{o.name}</td>
                      <td className="num">{o.done}</td><td className="num"><b>{fmtNum(o.done_sum)}</b></td>
                      <td className="num">{o.plain}</td><td className="num">{fmtNum(o.plain_sum)}</td>
                      <td className="num">{o.sales}</td><td className="num"><b>{fmtNum(o.revenue)}</b></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr>
                  <td>Jami</td>
                  <td className="num">{s.delivered.count}</td><td className="num">{fmtNum(s.delivered.revenue)}</td>
                  <td className="num">{s.plain.count}</td><td className="num">{fmtNum(s.plain.revenue)}</td>
                  <td className="num">{s.sales.count}</td><td className="num">{fmtNum(s.sales.revenue)}</td>
                </tr></tfoot>
              </table>
            </div>
          </section>
        )}

        <div className={admin && !op ? 'grid2' : ''}>
          {admin && !op && <section className="card-box">
            <h3>Operatorlar</h3>
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>Operator</th><th className="num">Jami</th>{STATUSES.map(x => <th key={x.key} className="num" title={x.label}><i className="dot" style={{ '--c': x.color }} />{x.label}</th>)}<th className="num">Konv.</th></tr></thead>
                <tbody>
                  {s.operators.map(o => (
                    <tr key={o.id} className={o.active ? '' : 'dim'}>
                      <td>{o.name}</td><td className="num">{o.total || 0}</td>
                      {STATUSES.map(x => <td key={x.key} className="num">{o[x.key] || 0}</td>)}
                      <td className="num"><b>{pct((o.sotildi || 0) + (o.muvaffaqiyatli || 0), o.total)}%</b></td>
                    </tr>
                  ))}
                  {!s.operators.length && <tr><td colSpan={STATUSES.length + 3} className="muted">Operator yo‘q — <Link to="/operators">qo‘shing</Link></td></tr>}
                </tbody>
              </table>
            </div>
          </section>}
          <section className="card-box">
            <h3>Manbalar</h3>
            <table className="tbl">
              <thead><tr><th>Manba</th><th className="num">Lead</th><th className="num">Sotildi</th><th className="num">Konv.</th><th className="num">Tushum</th></tr></thead>
              <tbody>
                {s.sources.map(x => <tr key={x.source}><td>{x.source}</td><td className="num">{x.total}</td><td className="num">{x.sold}</td><td className="num">{pct(x.sold, x.total)}%</td><td className="num">{fmtSumShort(x.revenue)}</td></tr>)}
                {!s.sources.length && <tr><td colSpan={5} className="muted">Ma’lumot yo‘q</td></tr>}
              </tbody>
            </table>
          </section>
        </div>

        {s.sites.length > 0 && (
          <section className="card-box">
            <h3>Landing versiyalari bo‘yicha</h3>
            <p className="muted sm" style={{ marginBottom: 10 }}>Qaysi dizayn ko‘proq lead va sotuv olib kelayotganini solishtiring.</p>
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>Sayt</th><th className="num">Lead</th><th className="num">Sotildi</th><th className="num">Sotib bo‘lmaydi</th><th className="num">Konversiya</th><th className="num">Tushum</th></tr></thead>
                <tbody>
                  {s.sites.map(x => (
                    <tr key={x.site}>
                      <td>{admin ? <Link to={`/leads?site=${x.site}`}><span className="src site">{String(x.site).toUpperCase()}</span></Link> : <span className="src site">{String(x.site).toUpperCase()}</span>} {x.name && x.name !== String(x.site).toUpperCase() ? x.name : ''}</td>
                      <td className="num">{x.total}</td><td className="num">{x.sold}</td><td className="num">{x.lost}</td><td className="num"><b>{pct(x.sold, x.total)}%</b></td><td className="num">{fmtSumShort(x.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {s.daily.length > 1 && (
          <section className="card-box">
            <h3>Kunlar bo‘yicha leadlar</h3>
            <DailyBars daily={s.daily} />
          </section>
        )}
      </>}
    </div>
  );
}

/* Operatorga biriktirilmagan sotuvlar ham alohida qatorda chiqadi — jami summa qatorlar yig'indisiga teng bo'lsin */
function withoutSeller(s) {
  const left = { id: 'none', name: 'Operatorsiz', active: true, done: s.delivered.count, done_sum: s.delivered.revenue, plain: s.plain.count, plain_sum: s.plain.revenue, sales: s.sales.count, revenue: s.sales.revenue };
  for (const o of s.operators) for (const k of ['done', 'done_sum', 'plain', 'plain_sum', 'sales', 'revenue']) left[k] -= o[k];
  return left.sales > 0 ? [...s.operators, left] : s.operators;
}

/* Holatlar: bitta segmentli chiziq + yorliqli legenda (rang yolg'iz ishlatilmaydi) */
function StatusBar({ byStatus, total }) {
  const [hover, setHover] = useState(null);
  return (
    <div>
      <div className="sbar" role="img" aria-label={STATUSES.map(x => `${x.label}: ${byStatus[x.key]}`).join(', ')}>
        {total === 0 ? <div className="sbar-empty" /> : STATUSES.filter(x => byStatus[x.key]).map(x => (
          <div key={x.key} style={{ flexGrow: byStatus[x.key], background: x.color }} onMouseEnter={() => setHover(x.key)} onMouseLeave={() => setHover(null)}
            title={`${x.label}: ${byStatus[x.key]} (${pct(byStatus[x.key], total)}%)`} className={hover && hover !== x.key ? 'fade' : ''} />
        ))}
      </div>
      <ul className="legend">
        {STATUSES.map(x => (
          <li key={x.key} onMouseEnter={() => setHover(x.key)} onMouseLeave={() => setHover(null)}>
            <i style={{ background: x.color }} />{x.label}<b>{byStatus[x.key]}</b><span>{pct(byStatus[x.key], total)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* Kunlik leadlar — bitta qator, bitta rang, hover'da qiymat */
function DailyBars({ daily, value = 'total', money = false }) {
  const [tip, setTip] = useState(null);
  const max = useMemo(() => Math.max(1, ...daily.map(d => d[value])), [daily, value]);
  const W = 640, H = 160, pad = money ? 54 : 24, bw = Math.min(64, (W - pad) / daily.length);
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H + 22}`} role="img" aria-label={money ? 'Kunlik tushum' : 'Kunlik leadlar'}>
        {[0.5, 1].map(f => <line key={f} x1={pad} x2={W} y1={H - (H - 10) * f} y2={H - (H - 10) * f} className="grid" />)}
        <text x={0} y={14} className="axis">{money ? fmtSumShort(max) : max}</text>
        <line x1={pad} x2={W} y1={H} y2={H} className="base" />
        {daily.map((d, i) => {
          const h = ((H - 10) * d[value]) / max, x = pad + i * bw + 1;
          return (
            <g key={d.day} onMouseEnter={() => setTip({ d, x: x + bw / 2 })} onMouseLeave={() => setTip(null)}>
              <rect x={x - 1} y={0} width={bw} height={H} fill="transparent" />
              <path d={`M${x} ${H}V${H - h + 4}q0 -4 4 -4h${Math.max(0, bw - 10)}q4 0 4 4V${H}z`} className={'bar' + (money ? ' money' : '')} opacity={tip && tip.d !== d ? 0.45 : 1} />
              {(i === 0 || i === daily.length - 1 || daily.length <= 10) && <text x={x + bw / 2 - 1} y={H + 16} className="axis" textAnchor="middle">{d.day.slice(8)}.{d.day.slice(5, 7)}</text>}
            </g>
          );
        })}
      </svg>
      {tip && <div className="tip" style={{ left: `${(tip.x / W) * 100}%` }}><b>{tip.d.day.slice(8)}.{tip.d.day.slice(5, 7)}</b> {money ? `${fmtSum(tip.d.revenue)} · ${tip.d.count} ta sotuv` : `${tip.d.total} ta lead · ${tip.d.sold} sotildi`}</div>}
    </div>
  );
}
