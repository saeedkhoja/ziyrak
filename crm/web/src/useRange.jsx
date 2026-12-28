import { useMemo, useState } from 'react';
import { addDays, toLocalInput } from './lib.js';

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

/* Davr tanlash (tayyor davrlar + N sanadan N sanagacha): { range — API uchun, picker — tugmalar, dates — tanlangan kunlar } */
export function useRange(initial = 'month') {
  const [picked, setPicked] = useState(initial); // tayyor davr yoki null (sana qo'lda tanlangan)
  const [dates, setDates] = useState(() => preset(initial));
  const { from, to } = dates;
  const range = useMemo(() => rangeOf({ from, to }), [from, to]);
  const pick = k => { setPicked(k); setDates(preset(k)); };
  // boshlanish tugashdan keyin bo'lib qolsa, ikkinchisi ham shu kunga suriladi
  const setDate = (k, v) => {
    setPicked(null);
    setDates(d => { const n = { ...d, [k]: v }; if (n.from && n.to && n.from > n.to) n[k === 'from' ? 'to' : 'from'] = v; return n; });
  };
  // bitta kunni tanlash (kanbandagi ‹ › uchun)
  const setDay = d => {
    const v = ymd(d);
    if (v === ymd(new Date())) return pick('today');
    setPicked(null); setDates({ from: v, to: v });
  };
  const picker = (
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
  );
  return { range, picker, dates, picked, pick, setDay };
}
