import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api, rupees } from './api.js';
import { CountUp } from './effects.jsx';

const day = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const today = () => new Date().toLocaleDateString('en-CA');
const form = (e) => Object.fromEntries(new FormData(e.target));
const STATE = { not_delivered: 'Not delivered yet', objected: 'Client raised an objection', due: 'Payment due', overdue: 'Overdue', paid: 'Paid' };

export function ChatImport({ onDraft }) {
  const [chat, setChat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try { onDraft(await api('/drafts', { method: 'POST', body: { chat } })); } catch (err) { setError(err.message); }
    setBusy(false);
  }
  return (
    <form className="card" onSubmit={run}>
      <h2>Start from a chat</h2>
      <p>Paste the conversation where you agreed the work. AI drafts the agreement; you check every line. Uses 1 AI check.</p>
      <label>Chat text<textarea value={chat} onChange={(e) => setChat(e.target.value)} rows={5} required maxLength={8000} placeholder={'Client: 5 page website venum, evlo?\nMe: 15000. Payment gateway illa.\nClient: ok, delivery aprom 10 days la pay panren'} /></label>
      <button disabled={busy}>{busy ? 'Reading the chat…' : 'Draft agreement'}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

const TONES = {
  English: (p) => `Hi ${p.client}, a reminder that ${p.amount} for "${p.name}" ${p.late ? `was due on ${p.due}` : `is due on ${p.due}`}. Could you please arrange it? Thank you.`,
  Tanglish: (p) => `Hi ${p.client}, "${p.name}" ku ${p.amount} ${p.due} ${p.late ? 'ke due aayiduchu' : 'ku due'}. Konjam payment anuppa mudiyuma? Nandri.`,
  Hinglish: (p) => `Hi ${p.client}, "${p.name}" ke ${p.amount} ${p.due} ${p.late ? 'ko due the' : 'ko due hain'}. Kya aap payment bhej sakte hain? Thank you.`,
};

function Reminder({ project, status }) {
  const [tone, setTone] = useState('English');
  const [copied, setCopied] = useState(false);
  const message = TONES[tone]({ client: project.client, name: project.name, amount: rupees(status.outstanding), due: day(status.dueDate), late: status.state === 'overdue' });
  return (
    <div className="order">
      <label>Reminder language<select value={tone} onChange={(e) => { setTone(e.target.value); setCopied(false); }}>{Object.keys(TONES).map((t) => <option key={t}>{t}</option>)}</select></label>
      <p className="quote">{message}</p>
      <button type="button" onClick={() => navigator.clipboard.writeText(message).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy'}</button>
    </div>
  );
}

export function GetPaid({ project, version, reload }) {
  const [status, setStatus] = useState(null);
  const [business, setBusiness] = useState(null);
  const [bankRate, setBankRate] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const id = project._id;
  const loadStatus = () => api(`/projects/${id}/payment${bankRate ? `?bankRate=${encodeURIComponent(bankRate)}` : ''}`).then(setStatus).catch((e) => setError(e.message));
  useEffect(() => { loadStatus(); }, [id, version, bankRate]);
  useEffect(() => { api('/business').then(setBusiness).catch((e) => setError(e.message)); }, []);

  const send = async (path, options) => {
    setError('');
    try { await api(path, options); await reload(); await loadStatus(); return true; } catch (e) { setError(e.message); return false; }
  };
  const link = project.clientToken ? `${location.origin}/client/${project.clientToken}` : '';
  const agreement = project.agreement?.status ?? 'none';
  const delivery = project.delivery?.deliveredAt ? project.delivery : null;
  if (!status || !business) return <p className={error ? 'error' : 'loading'}>{error || 'Loading…'}</p>;

  return (
    <section className="card">
      <h2>Get paid</h2>
      {link && (
        <div className="row">
          <input readOnly value={link} aria-label="Client page link" />
          <button type="button" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy client link'}</button>
        </div>
      )}

      <div className="order">
        <h3>1. Agreement</h3>
        {agreement === 'confirmed' ? <p><span className="tag accepted">Confirmed</span> by {project.agreement.confirmedBy} on {day(project.agreement.confirmedAt)}</p>
          : agreement === 'sent' ? <p><span className="tag sent">Waiting</span> Send the client link so they can confirm.</p>
            : <button type="button" onClick={() => send(`/projects/${id}/client-link`, { method: 'POST' })}>Ask client to confirm</button>}
      </div>

      <div className="order">
        <h3>2. Delivery</h3>
        {delivery && <p><span className={`tag ${delivery.status === 'objected' ? 'declined' : delivery.status === 'accepted' ? 'accepted' : 'sent'}`}>{delivery.status}</span> {day(delivery.deliveredAt)}: {delivery.note}</p>}
        {delivery?.status === 'objected' && <p className="error">Objection: {delivery.objection}</p>}
        {(!delivery || delivery.status === 'objected') && (
          <form onSubmit={(e) => { e.preventDefault(); send(`/projects/${id}/delivery`, { method: 'POST', body: form(e) }); }}>
            <div className="row">
              <label>What you delivered{delivery ? ' after fixing' : ''}<input name="note" required maxLength={1000} placeholder="Website live at the agreed address" /></label>
              <label>Date<input name="date" type="date" required defaultValue={today()} max={today()} /></label>
            </div>
            <button>Record delivery</button>
          </form>
        )}
      </div>

      <div className="order">
        <h3>3. Payment</h3>
        <p><span className={`tag ${status.state === 'overdue' ? 'declined' : status.state === 'paid' ? 'accepted' : 'sent'}`}>{STATE[status.state]}</span></p>
        <p className="price"><CountUp value={status.outstanding} /> <small>outstanding of {rupees(status.total)}</small></p>
        {status.dueDate && <p>Due <strong>{day(status.dueDate)}</strong>. {status.basis}.{status.daysOverdue > 0 && ` ${status.daysOverdue} days late.`}</p>}
        {status.covered ? (
          <>
            <p className="muted">You entered an Udyam registration dated before this agreement, so the MSMED Act's delayed-payment rules may apply.</p>
            {status.state === 'overdue' && <label>Current RBI bank rate, % (check rbi.org.in)<input type="number" min="0.1" max="30" step="0.05" value={bankRate} onChange={(e) => setBankRate(e.target.value)} /></label>}
            {status.interest != null && <p>Estimated interest at three times that rate: <strong>{rupees(status.interest)}</strong></p>}
          </>
        ) : <p className="muted">Statutory interest is not shown. It needs an Udyam registration as a micro or small enterprise, made before the work was agreed.</p>}
        {status.outstanding > 0 && (
          <form onSubmit={async (e) => { e.preventDefault(); const el = e.target; const f = form(e); if (await send(`/projects/${id}/payments`, { method: 'POST', body: { ...f, amount: Number(f.amount) } })) el.reset(); }}>
            <div className="row">
              <label>Amount received (₹)<input name="amount" type="number" min="1" required /></label>
              <label>Date<input name="date" type="date" required defaultValue={today()} /></label>
            </div>
            <button className="secondary">Record payment</button>
          </form>
        )}
        {status.dueDate && status.outstanding > 0 && <Reminder project={project} status={status} />}
      </div>

      <details className="order">
        <summary>Your business details</summary>
        <form onSubmit={async (e) => { e.preventDefault(); if (await send('/business', { method: 'PUT', body: form(e) })) setBusiness(await api('/business')); }}>
          <label>Business name (shown to clients)<input name="businessName" maxLength={100} defaultValue={business.businessName ?? ''} /></label>
          <label>GSTIN (optional; adds 18% GST for clients in India)<input name="gstin" maxLength={15} defaultValue={business.gstin ?? ''} /></label>
          <div className="row">
            <label>Udyam number (optional)<input name="udyamNumber" defaultValue={business.udyamNumber ?? ''} placeholder="UDYAM-TN-00-0000000" /></label>
            <label>Registration date<input name="udyamDate" type="date" defaultValue={business.udyamDate?.slice(0, 10) ?? ''} /></label>
          </div>
          <button className="secondary">Save details</button>
        </form>
      </details>

      <Link className="button" to={`/app/${id}/evidence`}>Open proof file</Link>
      <p className="tiny">Dates and interest are estimates, not legal advice.</p>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

export function ClientPage() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api(`/client/${token}`).then(setData).catch((e) => setError(e.message)); }, [token]);
  const send = (path, body) => { setError(''); api(`/client/${token}/${path}`, { method: 'POST', body }).then(setData).catch((e) => setError(e.message)); };
  if (!data) return <p className={error ? 'error' : 'loading'}>{error || 'Loading…'}</p>;
  const { agreement, delivery } = data;
  return (
    <div className="card narrow">
      <p className="tiny">From {data.from} to {data.client}</p>
      <h1>{data.name}</h1>
      <p>Included</p>
      <ul>{data.scope.map((l, i) => <li key={i}>{l}</li>)}</ul>
      {data.exclusions.length > 0 && <><p>Not included</p><ul>{data.exclusions.map((l, i) => <li key={i}>{l}</li>)}</ul></>}
      <p className="price">{rupees(data.price)}</p>
      {data.creditDays > 0 && <p>Payment within {data.creditDays} days of delivery.</p>}

      {agreement?.status === 'sent' && (
        <form className="order" onSubmit={(e) => { e.preventDefault(); send('confirm', form(e)); }}>
          <label>Type your name to confirm<input name="name" required maxLength={100} /></label>
          <button>I agree to this</button>
        </form>
      )}
      {agreement?.status === 'confirmed' && <p><span className="tag accepted">Agreement confirmed</span> by {agreement.confirmedBy}, {day(agreement.confirmedAt)}</p>}

      {delivery && (
        <div className="order">
          <p>Delivered on {day(delivery.deliveredAt)}: {delivery.note}</p>
          {delivery.status === 'delivered' ? (
            <>
              <button type="button" onClick={() => send('delivery', { decision: 'accepted' })}>Accept the work</button>
              <form onSubmit={(e) => { e.preventDefault(); send('delivery', { decision: 'objected', objection: form(e).objection }); }}>
                <label>Or write what is wrong<textarea name="objection" rows={3} required maxLength={1000} /></label>
                <button className="secondary">Send objection</button>
              </form>
            </>
          ) : <p><span className={`tag ${delivery.status === 'accepted' ? 'accepted' : 'declined'}`}>{delivery.status === 'accepted' ? 'Work accepted' : 'Objection sent'}</span> {delivery.objection}</p>}
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

const EVENT = {
  project_created: 'Project created', agreement_edited: 'Agreement edited', agreement_sent: 'Agreement sent to client', agreement_confirmed: 'Client confirmed agreement',
  revision_counted: 'Counted as a revision', revision_removed: 'Revision count removed',
  scope_check: 'Client request checked', change_order_sent: 'Change order sent', change_order_accepted: 'Client accepted change order', change_order_declined: 'Client declined change order',
  change_order_resent: 'Fresh link made', link_opened: 'Client opened the link',
  delivered: 'Work delivered', delivery_accepted: 'Client accepted delivery', delivery_objected: 'Client objected to delivery', payment_recorded: 'Payment recorded',
};
const FIELD = { name: 'Name', client: 'Client', scope: 'Included', exclusions: 'Not included', price: 'Price (₹)', hourlyRate: 'Hourly rate (₹)', creditDays: 'Days to pay', note: 'Note', date: 'Date', amount: 'Amount (₹)', message: 'Message', quote: 'Request', kind: 'Kind', verdict: 'Verdict', cited: 'Cited lines', rules: 'Rules applied', citedLine: 'Cited line', hours: 'Hours', title: 'Title', text: 'Text shown to the client', textHash: 'SHA-256 of that text', atUtc: 'Time (UTC)', atIst: 'Time (IST)', ip: 'IP address', userAgent: 'Browser', objection: 'Objection' };
const describe = (d) => Object.entries(d).filter(([, v]) => v !== '' && v !== null && !(Array.isArray(v) && !v.length)).map(([k, v]) => `${FIELD[k] ?? k}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' · ');

export function Evidence() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api(`/projects/${id}/evidence`).then(setData).catch((e) => setError(e.message)); }, [id]);
  if (!data) return <p className={error ? 'error' : 'loading'}>{error || 'Loading…'}</p>;
  const { project, supplier, payment, events, intact } = data;
  return (
    <article className="proof">
      <p className="no-print"><Link to={`/app/${id}`}>← Back</Link> <button type="button" onClick={() => window.print()}>Print or save as PDF</button></p>
      <h1>Proof file</h1>
      <p><strong>{project.name}</strong> for {project.client}{supplier.businessName && ` by ${supplier.businessName}`}{supplier.udyamNumber && ` (${supplier.udyamNumber})`}</p>
      <p>Agreed {rupees(project.price)} · Total with accepted changes {rupees(payment.total)} · Received {rupees(payment.paid)} · Outstanding {rupees(payment.outstanding)}{payment.dueDate && ` · Due ${day(payment.dueDate)}`}</p>
      <p><span className={`tag ${intact ? 'accepted' : 'declined'}`}>{intact ? 'Record chain intact' : 'Record chain broken'}</span></p>
      {events.length === 0 && <p>No events recorded yet.</p>}
      <ol className="timeline">
        {events.map((e) => (
          <li key={e.seq}>
            <strong>{EVENT[e.type] ?? e.type}</strong> <span className="muted">{new Date(e.at).toLocaleString('en-IN')}</span>
            <p className="pre">{describe(e.data)}</p>
            <code>{e.hash}</code>
          </li>
        ))}
      </ol>
      <p className="tiny">Recorded electronic acceptance with a hash-verified audit trail. Each entry includes a fingerprint of the one before, so later edits can be detected. This file is not a legal certificate or legal advice. Ask a professional before using it in a dispute.</p>
    </article>
  );
}
