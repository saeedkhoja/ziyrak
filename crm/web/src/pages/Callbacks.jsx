import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from '../App.jsx';
import { api, fmtTime, fmtPhone, dayLabel, startOfDay } from '../lib.js';
import { Icon, Spinner, Empty } from '../ui.jsx';

// Operator: barcha rejalashtirilgan qayta aloqalar, kunlar bo'yicha
export default function Callbacks() {
  const { version } = useApp();
  const [sp, setSp] = useSearchParams();
  const [items, setItems] = useState(null);
  useEffect(() => { api('/reminders').then(r => setItems(r.items)).catch(() => {}); }, [version]);

  const groups = [];
  for (const r of items || []) {
    const d = new Date(r.callback_at);
    const key = d < startOfDay(new Date()) ? 'O‘tib ketgan' : dayLabel(d);
    if (!groups.length || groups[groups.length - 1].key !== key) groups.push({ key, list: [] });
    groups[groups.length - 1].list.push(r);
  }
  const open = id => { const s = new URLSearchParams(sp); s.set('lead', id); setSp(s); };

  return (
    <div className="page narrow">
      <header className="page-head"><h1>Qayta aloqalar</h1></header>
      {!items ? <Spinner /> : !items.length ? <Empty>Rejalashtirilgan qayta aloqa yo‘q</Empty> : groups.map(g => (
        <section key={g.key} className="cb-group">
          <h3 className={g.key === 'O‘tib ketgan' ? 'late' : ''}>{g.key} <span>{g.list.length}</span></h3>
          {g.list.map(r => {
            const late = new Date(r.callback_at) < new Date();
            return (
              <button key={r.id} className={'cb-row' + (late ? ' late' : '')} onClick={() => open(r.id)}>
                <span className="cb-time"><Icon name="clock" size={14} />{fmtTime(r.callback_at).split(', ')[1]}</span>
                <span className="cb-main"><b>{r.name}</b><span>{fmtPhone(r.phone)}</span>{r.callback_note && <em>{r.callback_note}</em>}</span>
              </button>
            );
          })}
        </section>
      ))}
    </div>
  );
}
