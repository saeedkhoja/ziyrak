import { useState } from 'react';
import { fmtNum, fmtSum, pct } from './lib.js';

// Ikki xil sotuv alohida reyting qilinadi
const KINDS = {
  done: { tab: 'Muvaffaqiyatli sotuv', name: 'muvaffaqiyatli sotuv', sales: 'done', revenue: 'done_sum' },
  plain: { tab: 'Oddiy sotuv', name: 'oddiy sotuv', sales: 'plain', revenue: 'plain_sum' },
};
const METRICS = {
  sales: { tab: 'Soni', fmt: n => `${fmtNum(n)} ta` },
  revenue: { tab: 'Summasi', fmt: fmtSum },
};

/* Tartib: tanlangan ko'rsatkich (key), teng bo'lsa ikkinchisi (other). Ikkalasi ham teng bo'lsa — bir xil o'rin.
   Tanlangan turda sotuvi yo'q operatorga o'rin berilmaydi. */
function rank(list, key, other, count) {
  const rows = [...list].sort((a, b) => b[key] - a[key] || b[other] - a[other] || a.name.localeCompare(b.name));
  let prev = null;
  return rows.map((o, i) => {
    const place = !o[count] ? null : prev && prev[key] === o[key] && prev[other] === o[other] ? prev.place : i + 1;
    return (prev = { ...o, place });
  });
}

// Operatorga qisqa turtki: nechanchi o'rinda va oldingisiga qancha qoldi
function message(rows, me, key, fmt, kindName) {
  if (!me.place) return `Bu davrda hali ${kindName}ingiz yo‘q. Birinchi sotuv bilan reytingga kirasiz!`;
  if (me.place === 1) return rows.some(o => o.id !== me.id && o.place === 1) ? 'Siz 1-o‘rindasiz, lekin yolg‘iz emassiz!' : 'Siz 1-o‘rindasiz. Shu zaylda davom eting!';
  const ahead = rows.filter(o => o.place && o.place < me.place).at(-1);
  const gap = ahead[key] - me[key];
  return `Siz ${me.place}-o‘rindasiz. ` + (gap > 0 ? `${ahead.place}-o‘ringacha (${ahead.name}) ${fmt(gap)} qoldi.` : `${ahead.name} bilan juda yaqinsiz!`);
}

function Seg({ options, value, onChange, label }) {
  return (
    <div className="seg sm" role="group" aria-label={label}>
      {Object.entries(options).map(([k, o]) => <button key={k} className={value === k ? 'on' : ''} aria-pressed={value === k} onClick={() => onChange(k)}>{o.tab}</button>)}
    </div>
  );
}

export default function Ranking({ list, meId, self }) {
  const [kind, setKind] = useState('done');
  const [metric, setMetric] = useState('sales');
  if (!list?.length) return null;
  const K = KINDS[kind], { fmt } = METRICS[metric];
  const key = K[metric], other = K[metric === 'sales' ? 'revenue' : 'sales'];
  const rows = rank(list, key, other, K.sales), max = Math.max(1, ...rows.map(o => o[key]));
  const me = self && rows.find(o => o.id === meId);
  return (
    <section className="card-box">
      <div className="box-head">
        <div>
          <h3>Sotuvchilar reytingi</h3>
          <p className="muted sm rk-sub">{kind === 'done' ? 'Tanlangan davrda mijozga yetkazilgan sotuvlar' : 'Tanlangan davrda sotilgan, hali yetkazilmagan sotuvlar'}</p>
        </div>
        <div className="rk-filters">
          <Seg options={KINDS} value={kind} onChange={setKind} label="Sotuv turi" />
          <Seg options={METRICS} value={metric} onChange={setMetric} label="Nima bo‘yicha" />
        </div>
      </div>
      {me && <p className="rk-msg" aria-live="polite">{message(rows, me, key, fmt, K.name)}</p>}
      <ol className="rk">
        {rows.map(o => (
          <li key={o.id} className={(o.id === meId ? 'me' : '') + (o.place ? '' : ' none')}>
            <span className={'rk-place' + (o.place <= 3 && o.place ? ' p' + o.place : '')} aria-label={o.place ? `${o.place}-o‘rin` : 'O‘rin yo‘q'}>{o.place || '–'}</span>
            <div className="rk-body">
              <div className="rk-top">
                <b className="break">{o.name}{self && o.id === meId && <em>Siz</em>}</b>
                <strong>{fmt(o[key])}</strong>
              </div>
              <div className="rk-bar"><i className={kind} style={{ width: `${(o[key] / max) * 100}%` }} /></div>
              <div className="rk-kinds">
                <span><i className="done" />Muvaffaqiyatli: <b>{o.done} ta</b> · {fmtSum(o.done_sum)}</span>
                <span><i className="plain" />Oddiy: <b>{o.plain} ta</b> · {fmtSum(o.plain_sum)}</span>
              </div>
              <span className="muted sm">Jami {o.sales} ta · {fmtSum(o.revenue)} · konversiya {pct(o.leads_sold, o.leads)}%</span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
