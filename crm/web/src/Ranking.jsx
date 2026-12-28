import { useState } from 'react';
import { fmtNum, fmtSum, pct } from './lib.js';

const METRICS = {
  sales: { tab: 'Sotuvlar soni', fmt: n => `${fmtNum(n)} ta`, done: 'done', plain: 'plain' },
  revenue: { tab: 'Tushum', fmt: fmtSum, done: 'done_sum', plain: 'plain_sum' },
};

/* Tartib: tanlangan ko'rsatkich, teng bo'lsa ikkinchisi. Ikkalasi ham teng bo'lsa — bir xil o'rin.
   Sotuvi yo'q operatorga o'rin berilmaydi. */
function rank(list, key) {
  const other = key === 'revenue' ? 'sales' : 'revenue';
  const rows = [...list].sort((a, b) => b[key] - a[key] || b[other] - a[other] || a.name.localeCompare(b.name));
  let prev = null;
  return rows.map((o, i) => {
    const place = !o.sales ? null : prev && prev[key] === o[key] && prev[other] === o[other] ? prev.place : i + 1;
    return (prev = { ...o, place });
  });
}

// Operatorga qisqa turtki: nechanchi o'rinda va oldingisiga qancha qoldi
function message(rows, me, key) {
  if (!me.place) return 'Bu davrda hali sotuvingiz yo‘q. Birinchi sotuv bilan reytingga kirasiz!';
  if (me.place === 1) return rows.some(o => o.id !== me.id && o.place === 1) ? 'Siz 1-o‘rindasiz, lekin yolg‘iz emassiz!' : 'Siz 1-o‘rindasiz. Shu zaylda davom eting!';
  const ahead = rows.filter(o => o.place && o.place < me.place).at(-1);
  const gap = ahead[key] - me[key];
  return `Siz ${me.place}-o‘rindasiz. ` + (gap > 0 ? `${ahead.place}-o‘ringacha (${ahead.name}) ${METRICS[key].fmt(gap)} qoldi.` : `${ahead.name} bilan juda yaqinsiz!`);
}

export default function Ranking({ list, meId, self }) {
  const [key, setKey] = useState('sales');
  if (!list?.length) return null;
  const rows = rank(list, key), max = Math.max(1, ...rows.map(o => o[key]));
  const me = self && rows.find(o => o.id === meId);
  return (
    <section className="card-box">
      <div className="box-head">
        <div>
          <h3>Sotuvchilar reytingi</h3>
          <p className="muted sm rk-sub">Tanlangan davrdagi sotuvlar bo‘yicha</p>
        </div>
        <div className="seg sm">
          {Object.entries(METRICS).map(([k, m]) => <button key={k} className={key === k ? 'on' : ''} aria-pressed={key === k} onClick={() => setKey(k)}>{m.tab}</button>)}
        </div>
      </div>
      {me && <p className="rk-msg" aria-live="polite">{message(rows, me, key)}</p>}
      <ol className="rk">
        {rows.map(o => (
          <li key={o.id} className={(o.id === meId ? 'me' : '') + (o.place ? '' : ' none')}>
            <span className={'rk-place' + (o.place <= 3 && o.place ? ' p' + o.place : '')} aria-label={o.place ? `${o.place}-o‘rin` : 'O‘rin yo‘q'}>{o.place || '–'}</span>
            <div className="rk-body">
              <div className="rk-top">
                <b className="break">{o.name}{self && o.id === meId && <em>Siz</em>}</b>
                <strong>{METRICS[key].fmt(o[key])}</strong>
              </div>
              <div className="rk-bar"><i className="done" style={{ width: `${(o[METRICS[key].done] / max) * 100}%` }} /><i className="plain" style={{ width: `${(o[METRICS[key].plain] / max) * 100}%` }} /></div>
              <div className="rk-kinds">
                <span><i className="done" />Muvaffaqiyatli: <b>{o.done} ta</b> · {fmtSum(o.done_sum)}</span>
                <span><i className="plain" />Oddiy: <b>{o.plain} ta</b> · {fmtSum(o.plain_sum)}</span>
              </div>
              <span className="muted sm">Jami {key === 'revenue' ? `${o.sales} ta sotuv` : fmtSum(o.revenue)} · konversiya {pct(o.leads_sold, o.leads)}%</span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
