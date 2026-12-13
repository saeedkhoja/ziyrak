import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../App.jsx';
import { api } from '../lib.js';
import { EventItem } from '../LeadDrawer.jsx';
import { Spinner, Empty } from '../ui.jsx';

// Hamma jarayon: kim, qachon, qaysi leadni qaysi holatga o'tkazdi
export default function Activity() {
  const { version, operators } = useApp();
  const [items, setItems] = useState(null);
  const [user, setUser] = useState('');
  const [more, setMore] = useState(true);

  const load = useCallback(async before => {
    const r = await api('/events', { query: { limit: 50, before, user } });
    setItems(x => (before ? [...x, ...r.items] : r.items));
    setMore(r.items.length === 50);
  }, [user]);
  useEffect(() => { load(); }, [load, version]);

  return (
    <div className="page narrow">
      <header className="page-head">
        <h1>Faoliyat jurnali</h1>
        <select className="input sm" value={user} onChange={e => setUser(e.target.value)} aria-label="Operator">
          <option value="">Hamma</option>
          {operators.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </header>
      {!items ? <Spinner /> : !items.length ? <Empty>Hozircha hech narsa yo‘q</Empty> : (
        <div className="card-box">
          <ol className="timeline">{items.map(ev => <EventItem key={ev.id} ev={ev} showLead />)}</ol>
          {more && <button className="btn ghost block" onClick={() => load(items[items.length - 1].id)}>Yana yuklash</button>}
        </div>
      )}
    </div>
  );
}
