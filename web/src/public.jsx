import { Breakdown } from './price.jsx';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { api, rupees } from './api.js';
import { useSession } from './session.js';
import { useReveal } from './useReveal.js';
import { CountUp, Demo, Ticker, Words } from './effects.jsx';

export function Home() {
  const section = useReveal();
  const trust = useReveal();
  return (
    <>
      <section className="hero">
        <p className="pill"><span className="dot" />Introducing <strong>ScopeGuard</strong><span className="wide">· for India’s freelancers</span></p>
        <Words parts={[['From chat message to'], ['money received.', true]]} />
        <p className="lead">Turn a chat deal into a confirmed agreement, charge for extra work, record delivery and know when payment is due, with a proof file if it is not.</p>
        <div className="row center">
          <Link to="/signup" className="button big">Get started</Link>
          <Link to="/pricing" className="button ghost big">See pricing</Link>
        </div>
        <p className="tiny">Free for one project · No card needed</p>
        <ul className="facts">
          <li><strong>3 languages</strong><span>English, Hinglish, Tanglish</span></li>
          <li><strong>R1–R5</strong><span>Fixed rules check the AI</span></li>
          <li><strong>Paise-exact</strong><span>Prices worked out by code</span></li>
          <li><strong>SHA-256</strong><span>Hash-chained proof file</span></li>
        </ul>
        <Demo />
      </section>
      <Ticker />
      <section className="section" ref={section}>
        <p className="pill light" data-reveal>How it works · 5 steps</p>
        <h2 className="display" data-reveal>One record, <em>start to</em> payment.</h2>
        <div className="grid steps">
          <div className="card" data-reveal><span className="num">1</span><h3>Agree</h3><p>Paste the chat. AI drafts the scope, price and payment days. Your client confirms by link.</p></div>
          <div className="card" data-reveal><span className="num">2</span><h3>Change</h3><p>New request? See the agreed line it hits or misses, and send a priced change order.</p></div>
          <div className="card" data-reveal><span className="num">3</span><h3>Deliver</h3><p>Record what you handed over. The client accepts it or writes what is wrong.</p></div>
          <div className="card" data-reveal><span className="num">4</span><h3>Collect</h3><p>See the due date, record payments and send a reminder in English, Hinglish or Tanglish.</p></div>
          <div className="card" data-reveal><span className="num">5</span><h3>Prove</h3><p>A dated proof file where each entry is chained to the last, ready to print.</p></div>
        </div>
        <p className="tiny">AI can be wrong, so check every draft. Payment dates are estimates, not legal advice.</p>
      </section>
      <section className="section" ref={trust}>
        <p className="pill light" data-reveal>Why you can trust a verdict · Not “the AI said so”</p>
        <h2 className="display" data-reveal>Every rupee <em>traced</em> to a line.</h2>
        <div className="grid steps">
          <div className="card" data-reveal><span className="num">S1 · E1 · T2</span><h3>Numbered lines</h3><p>Your agreement is saved as numbered lines. The AI may only cite a line number; you see the line you saved, never text the AI wrote.</p></div>
          <div className="card" data-reveal><span className="num">R1–R5</span><h3>Fixed rules</h3><p>Plain code checks every answer. An excluded line beats an included one. No supporting line means “unclear”. Revision limits are counted from your records.</p></div>
          <div className="card" data-reveal><span className="num">3 / 3</span><h3>Asked three times</h3><p>A firm verdict must come out the same in three separate runs. If the runs disagree, you get one clear question to ask your client instead.</p></div>
          <div className="card" data-reveal><span className="num">O · M · P</span><h3>Priced by code</h3><p>Hours use a three-point estimate, adjusted by your own past jobs. The price is worked out in paise on our server; GST only with your GSTIN.</p></div>
          <div className="card" data-reveal><span className="num">SHA-256</span><h3>Recorded acceptance</h3><p>The client ticks and accepts by a single-use link. The exact text, time and browser go into a hash-chained log you can print.</p></div>
        </div>
        <p className="tiny">A recorded electronic acceptance with a hash-verified audit trail. It is not a legal signature.</p>
      </section>
    </>
  );
}

export function Pricing() {
  const { user, setUser } = useSession();
  const [error, setError] = useState('');
  const join = () => api('/waitlist', { method: 'POST' }).then(setUser).catch((e) => setError(e.message));
  return (
    <>
      <h1>Pricing</h1>
      <p className="muted">We are in early access. Paid plans are not on sale and no payment is taken.</p>
      <div className="grid">
        <div className="card">
          <h3>Free</h3><p className="price">₹0</p>
          <ul><li>1 project</li><li>10 AI checks a month</li><li>Client approval links</li></ul>
          <Link to={user ? '/app' : '/signup'} className="button">Start free</Link>
        </div>
        <div className="card featured">
          <h3>Pro</h3><p className="price">₹499<small>/month</small></p>
          <ul><li>15 projects</li><li>300 AI checks a month</li><li>Client approval links</li></ul>
          {!user ? <Link to="/signup" className="button">Sign up to join the waitlist</Link>
            : <button onClick={join} disabled={user.waitlisted}>{user.waitlisted ? 'You are on the waitlist' : 'Join the waitlist'}</button>}
        </div>
        <div className="card">
          <h3>Studio</h3><p className="price">₹1,499<small>/month</small></p>
          <ul><li>3 team members</li><li>1,500 AI checks a month</li></ul>
          <p className="tiny">Planned. Team accounts are not built yet.</p>
          <button disabled>Coming soon</button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
    </>
  );
}

export function Auth({ mode }) {
  const { user, setUser } = useSession();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const signup = mode === 'signup';
  if (user) return <Navigate to="/app" replace />;
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      setUser(await api(`/auth/${mode}`, { method: 'POST', body: Object.fromEntries(new FormData(e.target)) }));
      navigate('/app');
    } catch (err) { setError(err.message); setBusy(false); }
  }
  return (
    <form className="card narrow" onSubmit={submit}>
      <h1>{signup ? 'Create your account' : 'Log in'}</h1>
      <label>Email<input name="email" type="email" required autoComplete="email" /></label>
      <label>Password<input name="password" type="password" required minLength={8} maxLength={72} autoComplete={signup ? 'new-password' : 'current-password'} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'Please wait…' : signup ? 'Sign up' : 'Log in'}</button>
      <p className="muted">{signup ? <>Have an account? <Link to="/login">Log in</Link></> : <>New here? <Link to="/signup">Sign up</Link></>}</p>
    </form>
  );
}

export function Share() {
  const { token } = useParams();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [approved, setApproved] = useState(false);
  useEffect(() => {
    const meta = Object.assign(document.createElement('meta'), { name: 'referrer', content: 'no-referrer' });
    document.head.append(meta);
    api(`/share/${token}`).then(setOrder).catch((e) => setError(e.message));
    return () => meta.remove();
  }, [token]);
  const decide = (decision) => api(`/share/${token}`, { method: 'POST', body: { decision, approved, textHash: order.textHash } }).then(setOrder).catch((e) => setError(e.message));
  if (!order) return <p className={error ? 'error' : 'loading'}>{error || 'Loading…'}</p>;
  const total = rupees(order.totalPaise / 100);
  return (
    <div className="card narrow">
      <p className="muted">Change order for {order.client}: {order.project}</p>
      <h1>{order.title}</h1>
      <p className="pre">{order.description}</p>
      {order.quote && <><p className="tiny">Your request</p><p className="pre quote">{order.quote}</p></>}
      {order.cited.map((l) => <p key={l.id}><strong>{l.id}</strong> ({l.type}): {l.text}</p>)}
      <p className="price"><CountUp value={order.totalPaise / 100} /></p>
      <Breakdown order={order} />
      {order.status === 'sent' ? (
        <>
          <label className="check"><input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} /> I approve this extra work at {total}</label>
          <div className="row"><button disabled={!approved} onClick={() => decide('accepted')}>Accept</button><button className="secondary" onClick={() => decide('declined')}>Decline</button></div>
          <p className="tiny">Accepting makes a recorded electronic acceptance with a hash-verified audit trail.</p>
        </>
      ) : (
        <p><strong>You {order.status} this change order.</strong>{order.status === 'accepted' && <span className="tiny"> Recorded electronic acceptance with a hash-verified audit trail.</span>}</p>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
