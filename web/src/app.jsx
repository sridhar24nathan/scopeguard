import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, rupees } from './api.js';
import { useSession } from './session.js';
import { CountUp } from './effects.jsx';
import { Breakdown } from './price.jsx';
import { ChatImport, GetPaid } from './getpaid.jsx';

const toLines = (s) => s.split('\n').map((l) => l.trim()).filter(Boolean);
const VERDICT = { in_scope: 'In scope', out_of_scope: 'Out of scope', unclear: 'Unclear', not_a_request: 'Not a new request' };
const KIND = { new_feature: 'New work', change_existing: 'Change to existing work', bug_fix: 'Bug report', question: 'Question', approval: 'Approval or thanks' };
const RULE = {
  R1: 'A line number the AI made up was removed.',
  R2: 'Marked unclear: an exclusion applies to a request the AI called in scope.',
  R3: 'Marked unclear: no included line supports "in scope".',
  R4: 'Out of scope: the included revisions are used up.',
  AF: 'Marked unclear: three AI answers did not agree.',
};

export function Dashboard() {
  const { user, refresh } = useSession();
  const navigate = useNavigate();
  const [projects, setProjects] = useState(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState(null);
  useEffect(() => { api('/projects').then(setProjects).catch((e) => setError(e.message)); }, []);

  async function create(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try {
      const project = await api('/projects', {
        method: 'POST',
        body: { ...f, scope: toLines(f.scope), exclusions: toLines(f.exclusions), price: Number(f.price), hourlyRate: Number(f.hourlyRate), creditDays: Number(f.creditDays || 0), revisionLimit: f.revisionLimit === '' ? null : Number(f.revisionLimit), clientInIndia: f.clientInIndia === 'yes' },
      });
      await refresh();
      navigate(`/app/${project._id}`);
    } catch (err) { setError(err.message); }
  }

  if (!projects) return <p className={error ? 'error' : 'loading'}>{error || 'Loading…'}</p>;
  const full = user.projectsUsed >= user.limits.projects;
  return (
    <>
      <h1>Your projects</h1>
      <p className="muted">{user.projectsUsed} of {user.limits.projects} projects, {user.checksUsed} of {user.limits.checks} checks used this month.</p>
      {projects.map((p) => (
        <Link key={p._id} to={`/app/${p._id}`} className="card block"><strong>{p.name}</strong> <span className="muted">{p.client}, {rupees(p.price)}</span></Link>
      ))}
      {full ? <p>You have reached your plan’s project limit. <Link to="/pricing">See plans</Link></p> : (
        <>
        <ChatImport onDraft={async (d) => { setDraft({ ...d, key: Date.now() }); await refresh(); }} />
        <form className="card" onSubmit={create} key={draft?.key ?? 'blank'}>
          <h2>{draft ? 'Check the draft' : 'New project'}</h2>
          {draft?.unclear.length > 0 && <div className="quote"><p>Settle these before you start:</p><ul>{draft.unclear.map((q, i) => <li key={i}>{q}</li>)}</ul></div>}
          <div className="row">
            <label>Project name<input name="name" required maxLength={100} defaultValue={draft?.name} /></label>
            <label>Client<input name="client" required maxLength={100} defaultValue={draft?.client} /></label>
          </div>
          <label>Agreed scope, one item per line<textarea name="scope" rows={5} required defaultValue={draft?.scope.join('\n')} placeholder={'5 page website\nContact form'} /></label>
          <label>Not included, one item per line<textarea name="exclusions" rows={3} defaultValue={draft?.exclusions.join('\n')} placeholder="Online payments" /></label>
          <div className="row">
            <label>Fixed price (₹)<input name="price" type="number" min="1" required defaultValue={draft?.price || ''} /></label>
            <label>Your hourly rate (₹)<input name="hourlyRate" type="number" min="1" required /></label>
            <label>Revisions included (optional)<input name="revisionLimit" type="number" min="0" max="50" /></label>
            <label>Client is in<select name="clientInIndia" defaultValue="yes"><option value="yes">India</option><option value="no">Another country</option></select></label>
            <label>Days to pay after delivery<input name="creditDays" type="number" min="0" max="365" defaultValue={draft?.creditDays || 15} /></label>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <button>Save project</button>
        </form>
        </>
      )}
    </>
  );
}

function Order({ order, reload, onError }) {
  const [copied, setCopied] = useState(false);
  // The server keeps only a hash, so a link is visible just after it is made.
  const [link, setLink] = useState('');
  const send = () => api(`/change-orders/${order._id}/send`, { method: 'POST' }).then((r) => { setLink(r.url); setCopied(false); return reload(); }).catch((e) => onError(e.message));
  return (
    <div className="order">
      <strong>Change order: {order.title}</strong>
      <p>{order.hours} h, {rupees(order.amount)} <span className={`tag ${order.status}`}>{order.status}</span></p>
      <Breakdown order={order} />
      {order.status === 'accepted' && (
        <form className="row" onSubmit={(e) => { e.preventDefault(); const hours = Number(new FormData(e.target).get('hours')); api(`/change-orders/${order._id}/actual-hours`, { method: 'POST', body: { hours } }).then(reload).catch((err) => onError(err.message)); }}>
          <label>How many hours did it really take?<input name="hours" type="number" step="0.5" min="0.5" max="2000" required defaultValue={order.actualHours} /></label>
          <button className="secondary">Save</button>
        </form>
      )}
      {order.status === 'draft' && <button onClick={send}>Create client link</button>}
      {order.status === 'sent' && (link ? (
        <>
          <div className="row"><input readOnly value={link} aria-label="Client link" />
            <button onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy'}</button></div>
          <p className="tiny">Works once, for 7 days. Copy it now: it is not shown again.</p>
        </>
      ) : <button className="secondary" onClick={send}>Make a fresh link (the old one stops working)</button>)}
    </div>
  );
}

function OrderForm({ check, order, rate, reload, onError }) {
  const [form, setForm] = useState({
    title: order?.title ?? check.changeTitle ?? '',
    description: order?.description ?? check.changeDescription ?? '',
    hours: order?.hours ?? (check.hours || 1),
  });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  async function save(e) {
    e.preventDefault();
    const body = { ...form, hours: Number(form.hours) };
    try {
      if (order) await api(`/change-orders/${order._id}`, { method: 'PUT', body });
      else await api(`/checks/${check._id}/change-order`, { method: 'POST', body });
      await reload();
    } catch (err) { onError(err.message); }
  }
  return (
    <details>
      <summary>{order ? 'Edit draft' : 'Create change order'}</summary>
      <form onSubmit={save}>
        <label>Title<input value={form.title} onChange={set('title')} required maxLength={150} /></label>
        <label>Description<textarea value={form.description} onChange={set('description')} rows={3} required maxLength={1500} /></label>
        <label>Hours<input type="number" step="0.5" min="0.5" max="500" value={form.hours} onChange={set('hours')} required /></label>
        <p className="muted">The price is worked out when you save: hours rounded up to the next half, at {rupees(rate)} an hour.</p>
        <button>Save draft</button>
      </form>
    </details>
  );
}

export function Project() {
  const { id } = useParams();
  const { user, refresh } = useSession();
  const [data, setData] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const load = () => api(`/projects/${id}`).then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, [id]);

  async function check(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const { checks: found, dropped, skipped, cached } = await api(`/projects/${id}/checks`, { method: 'POST', body: { message } });
      setNote([
        cached && 'Same message as before: showing the earlier result. It was not counted again.',
        !found.length && 'No request was found in that message.',
        dropped > 0 && `${dropped} part(s) could not be matched to your message and were left out. Read the message yourself.`,
        skipped > 0 && `${skipped} more request(s) were not checked. Paste them separately.`,
      ].filter(Boolean).join(' '));
      setMessage('');
      await Promise.all([load(), refresh()]);
    } catch (err) { setError(err.message); }
    setBusy(false);
  }

  if (!data) return <p className={error ? 'error' : 'loading'}>{error || 'Loading…'}</p>;
  const { project, checks, orders, acceptedTotal, revisionsUsed } = data;
  const limit = project.revisionLimit;
  const countRevision = (check, used) => api(`/checks/${check._id}/revision`, { method: 'POST', body: { used } }).then(load).catch((e) => setError(e.message));
  return (
    <>
      <h1>{project.name}</h1>
      <p className="muted">{project.client}, {rupees(project.price)} fixed, {rupees(project.hourlyRate)} an hour. Accepted extra work: <strong><CountUp value={acceptedTotal} /></strong></p>
      {limit != null && <p className="muted">Revisions used: {revisionsUsed} of {limit}</p>}
      <details className="card"><summary>Agreed scope</summary>
        <ul>{project.lines.map((l) => <li key={l.id}><strong>{l.id}</strong> {l.text}</li>)}</ul>
      </details>
      <GetPaid project={project} version={`${acceptedTotal}-${(project.payments ?? []).length}-${project.delivery?.status}`} reload={load} />
      <form className="card" onSubmit={check}>
        <label>Paste the client’s message<textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={4} required maxLength={3000} /></label>
        <button disabled={busy}>{busy ? 'Checking…' : 'Check scope'}</button>
        <span className="muted"> {user.checksUsed} of {user.limits.checks} used this month</span>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
      <button className="link" onClick={load}>Refresh client decisions</button>
      {note && <p className="error" role="status">{note}</p>}
      {checks.map((c) => {
        const order = orders.find((o) => o.check === c._id);
        return (
          <article className="card" key={c._id}>
            {c.quote ? (
              <>
                <p className="tiny">Request {c.askId} · {KIND[c.kind]}</p>
                <p className="pre quote">{c.quote}</p>
                <p className="muted">{c.gist}</p>
                <details><summary>Full message</summary><p className="pre">{c.message}</p></details>
              </>
            ) : <p className="pre quote">{c.message}</p>}
            <p><span className={`tag ${c.verdict}`}>{VERDICT[c.verdict]}</span> {c.hours > 0 && `about ${c.hours} h`}</p>
            {c.cited?.length > 0 ? c.cited.map((l) => <p key={l.id}><strong>{l.id}</strong> ({l.type}): {l.text}</p>)
              : !c.notListed && c.verdict !== 'not_a_request' && <p>{c.citedLine ? <strong>{c.citedLine}</strong> : <em>No agreed line applies.</em>}</p>}
            {c.notListed && <><p><strong>Not in the agreed list.</strong> Closest lines by wording:</p><ul>{c.nearest.map((l) => <li key={l.id}><strong>{l.id}</strong> {l.text}</li>)}</ul></>}
            {c.rules?.filter((r) => RULE[r]).map((r) => <p key={r} className="tiny">{r === 'AF' ? '' : `Rule ${r}. `}{RULE[r]}</p>)}
            {limit != null && c.verdict !== 'not_a_request' && (c.revisionUsedAt
              ? <p><span className="tag sent">Counted as a revision</span> <button type="button" className="link" onClick={() => countRevision(c, false)}>Undo</button></p>
              : revisionsUsed < limit && <p><button type="button" className="secondary" onClick={() => countRevision(c, true)}>Count as a revision</button></p>)}
            {c.retrieval === 'keyword' && <p className="tiny">Large agreement: only the closest included lines by keyword search, plus all exclusions and terms, were checked. Search by meaning is not built yet.</p>}
            {c.estimate?.m > 0 && c.verdict !== 'in_scope' && (
              <p className="tiny">Estimate: {c.estimate.o} / {c.estimate.m} / {c.estimate.p} h → {c.estimate.e.toFixed(1)} h{c.estimate.n > 0 && `, blended with ${c.estimate.n} past job(s)`}{c.estimate.bias && c.estimate.bias !== 1 ? `, your past-work factor ×${c.estimate.bias.toFixed(2)}` : ''}</p>
            )}
            {c.estimate?.wide && c.verdict !== 'in_scope' && <p className="error">The hours range is very wide. Consider asking the client a question before quoting.</p>}
            {c.reason && <p>{c.reason}</p>}
            {c.reply && <p className="pre"><span className="muted">Suggested reply: </span>{c.reply}</p>}
            {order && <Order order={order} reload={load} onError={setError} />}
            {(order ? order.status === 'draft' : !['in_scope', 'not_a_request'].includes(c.verdict)) && (
              <OrderForm check={c} order={order} rate={project.hourlyRate} reload={load} onError={setError} />
            )}
          </article>
        );
      })}
    </>
  );
}
