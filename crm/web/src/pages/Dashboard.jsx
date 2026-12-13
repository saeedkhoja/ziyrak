import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../App.jsx';
import { api, STATUSES, startOfDay, addDays, pct } from '../lib.js';
import { Spinner } from '../ui.jsx';

const RANGES = [['today', 'Bugun'], ['7', '7 kun'], ['30', '30 kun'], ['all', 'Hammasi']];
function rangeOf(r) {
  const t = startOfDay(new Date());
  if (r === 'today') return { from: t.toISOString(), to: addDays(t, 1).toISOString() };
  if (r === 'all') return {};
  return { from: addDays(t, -(+r - 1)).toISOString(), to: addDays(t, 1).toISOString() };
}

export default function Dashboard() {
  const { version, toast, bump } = useApp();
  const [range, setRange] = useState('7');
  const [s, setS] = useState(null);

  useEffect(() => { api('/stats', { query: rangeOf(range) }).then(setS).catch(e => toast(e.message, { type: 'err' })); }, [range, version, toast]);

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
        <h1>Dashboard</h1>
        <div className="seg sm">
          {RANGES.map(([k, l]) => <button key={k} className={range === k ? 'on' : ''} onClick={() => setRange(k)}>{l}</button>)}
        </div>
      </header>
      {!s ? <Spinner /> : <>
        <div className="tiles">
          <div className="tile"><span>Jami leadlar</span><b>{s.total}</b></div>
          <div className="tile"><span>Sotildi</span><b>{s.byStatus.sotildi}</b><em>konversiya {pct(s.byStatus.sotildi, s.total)}%</em></div>
          <div className={'tile' + (s.unassigned ? ' warn' : '')}>
            <span>Taqsimlanmagan</span><b>{s.unassigned}</b>
            {s.unassigned > 0 && <button className="btn sm" onClick={distribute}>Operatorlarga teng bo‘lish</button>}
          </div>
          <div className={'tile' + (s.overdue ? ' bad' : '')}><span>Muddati o‘tgan qayta aloqa</span><b>{s.overdue}</b></div>
        </div>

        <section className="card-box">
          <h3>Holatlar bo‘yicha</h3>
          <StatusBar byStatus={s.byStatus} total={s.total} />
        </section>

        <div className="grid2">
          <section className="card-box">
            <h3>Operatorlar</h3>
            <div className="table-wrap">
              <table className="tbl">
                <thead><tr><th>Operator</th><th className="num">Jami</th>{STATUSES.map(x => <th key={x.key} className="num" title={x.label}><i className="dot" style={{ '--c': x.color }} />{x.label}</th>)}<th className="num">Konv.</th></tr></thead>
                <tbody>
                  {s.operators.map(o => (
                    <tr key={o.id} className={o.active ? '' : 'dim'}>
                      <td>{o.name}</td><td className="num">{o.total || 0}</td>
                      {STATUSES.map(x => <td key={x.key} className="num">{o[x.key] || 0}</td>)}
                      <td className="num"><b>{pct(o.sotildi, o.total)}%</b></td>
                    </tr>
                  ))}
                  {!s.operators.length && <tr><td colSpan={8} className="muted">Operator yo‘q — <Link to="/operators">qo‘shing</Link></td></tr>}
                </tbody>
              </table>
            </div>
          </section>
          <section className="card-box">
            <h3>Manbalar</h3>
            <table className="tbl">
              <thead><tr><th>Manba</th><th className="num">Lead</th><th className="num">Sotildi</th><th className="num">Konv.</th></tr></thead>
              <tbody>
                {s.sources.map(x => <tr key={x.source}><td>{x.source}</td><td className="num">{x.total}</td><td className="num">{x.sold}</td><td className="num">{pct(x.sold, x.total)}%</td></tr>)}
                {!s.sources.length && <tr><td colSpan={4} className="muted">Ma’lumot yo‘q</td></tr>}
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
                <thead><tr><th>Sayt</th><th className="num">Lead</th><th className="num">Sotildi</th><th className="num">Sotib bo‘lmaydi</th><th className="num">Konversiya</th></tr></thead>
                <tbody>
                  {s.sites.map(x => (
                    <tr key={x.site}>
                      <td><Link to={`/leads?site=${x.site}`}><span className="src site">{String(x.site).toUpperCase()}</span></Link> {x.name && x.name !== String(x.site).toUpperCase() ? x.name : ''}</td>
                      <td className="num">{x.total}</td><td className="num">{x.sold}</td><td className="num">{x.lost}</td><td className="num"><b>{pct(x.sold, x.total)}%</b></td>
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
function DailyBars({ daily }) {
  const [tip, setTip] = useState(null);
  const max = useMemo(() => Math.max(1, ...daily.map(d => d.total)), [daily]);
  const W = 640, H = 160, pad = 24, bw = (W - pad) / daily.length;
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H + 22}`} role="img" aria-label="Kunlik leadlar">
        {[0.5, 1].map(f => <line key={f} x1={pad} x2={W} y1={H - (H - 10) * f} y2={H - (H - 10) * f} className="grid" />)}
        <text x={0} y={14} className="axis">{max}</text>
        <line x1={pad} x2={W} y1={H} y2={H} className="base" />
        {daily.map((d, i) => {
          const h = ((H - 10) * d.total) / max, x = pad + i * bw + 1;
          return (
            <g key={d.day} onMouseEnter={() => setTip({ d, x: x + bw / 2 })} onMouseLeave={() => setTip(null)}>
              <rect x={x - 1} y={0} width={bw} height={H} fill="transparent" />
              <path d={`M${x} ${H}V${H - h + 4}q0 -4 4 -4h${Math.max(0, bw - 10)}q4 0 4 4V${H}z`} className="bar" opacity={tip && tip.d !== d ? 0.45 : 1} />
              {(i === 0 || i === daily.length - 1 || daily.length <= 10) && <text x={x + bw / 2 - 1} y={H + 16} className="axis" textAnchor="middle">{d.day.slice(8)}.{d.day.slice(5, 7)}</text>}
            </g>
          );
        })}
      </svg>
      {tip && <div className="tip" style={{ left: `${(tip.x / W) * 100}%` }}><b>{tip.d.day.slice(8)}.{tip.d.day.slice(5, 7)}</b> {tip.d.total} ta lead · {tip.d.sold} sotildi</div>}
    </div>
  );
}
