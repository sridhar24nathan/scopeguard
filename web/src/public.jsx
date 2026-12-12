import { Breakdown } from './price.jsx';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { Bubble, Coin, Scene, Stars } from './scene.jsx';
import { api, rupees } from './api.js';
import { useSession } from './session.js';
import { useReveal } from './useReveal.js';
import { CountUp, Ticker, Words } from './effects.jsx';

// The scroll story: each step lines up with one stage of the 3D scene next to it.
const STEPS = [
  ['1 · Message', 'A client message arrives', '“The site looks great! Please add UPI payments, and add an Instagram link in the footer.” Paste the message into ScopeGuard and it splits it into separate asks.'],
  ['2 · Scope check', 'Every ask meets your agreement', 'UPI payments hits line E1, “Online payments not included”, so it is extra work. The footer link sits inside S1. Fixed rules R1–R5 check the AI; an excluded line always wins.'],
  ['3 · Price', 'Extra work, priced by code', 'Hours O 3, M 4, P 8 give 4.5 hours. At ₹500 an hour that is ₹2,250, plus ₹405 GST when you have a GSTIN: ₹2,655, counted in whole paise.'],
  ['4 · Approval', 'Your client says yes on their phone', 'They open a single-use link, no account needed, tick “I approve this extra work at ₹2,655” and accept. Nothing is sent until you click Send.'],
  ['5 · Proof', 'Every step is chained into proof', 'Scope saved, check run, order sent, accepted: each event is hashed onto the one before it. Print the proof file, see the payment due date and send a polite reminder.'],
];
const HERO_ASKS = [
  ['The site looks great!', 'b1', 0.35], ['Can you also add a blog?', 'b2', 0.6], ['Could you make a logo too?', 'b3', 0.25],
  ['Please add UPI payments', 'b4', 0.5], ['One more page please', 'b5', 0.3], ['Add an Instagram link in the footer', 'b6', 0.7],
];
const TRUST = [
  ['S1', 'Numbered lines', 'Your agreement is saved as S, E and T lines. The AI may only cite a line number; you always see the line you saved.'],
  ['R1–R5', 'Fixed rules R1–R5', 'Plain code checks every answer. An excluded line beats an included one; no supporting line means “unclear”.'],
  ['×3', 'Asked three times', 'A firm verdict must come out the same in three runs. If not, you get one clear question for your client.'],
  ['₹', 'Priced by code', 'The model never writes a price, link or email. Rupees are counted in whole paise on the server.'],
  ['✓', 'Recorded acceptance', 'The client ticks and accepts by a single-use link. The exact text, time, IP and browser go into a hash-chained log.'],
  ['Send', 'Nothing sent alone', 'Every reply and change order is a draft. Nothing reaches your client until you click Send.'],
];
const FAQ = [
  ['How does ScopeGuard decide if a request is extra?', 'Your agreement is saved as numbered lines. The AI may only cite line numbers, then fixed rules check its answer: an excluded line beats an included one, no supporting line means “unclear”, and revision limits are counted from your records.'],
  ['Can the AI be wrong?', 'Yes. That is why a firm verdict must agree across three runs, unclear cases come with one clear question for your client, and nothing reaches your client until you click Send.'],
  ['Which languages does it understand?', 'Client messages in English, Hinglish and Tanglish, in Roman, Devanagari or Tamil script. The site itself is in English for now.'],
  ['How much does it cost?', 'Free for one project and 10 AI checks a month. Pro at ₹499 a month is planned; in early access no payment is taken.'],
  ['Is the client’s approval a legal signature?', 'No. It is a recorded electronic acceptance with a hash-verified audit trail: the exact text shown, the time in UTC and IST, the IP address and the browser.'],
  ['Does it connect to WhatsApp?', 'Not yet. You paste the client’s message into ScopeGuard and send the approval link yourself.'],
];

export function Home() {
  const number = useReveal();
  const trust = useReveal();
  const faq = useReveal();
  const cta = useReveal();
  const { hash } = useLocation();
  const { user } = useSession();
  const start = user ? '/app' : '/signup';
  const root = useRef(null);
  const story = useRef(null);
  const [step, setStep] = useState(0);
  useEffect(() => { if (hash) document.querySelector(hash)?.scrollIntoView(); }, [hash]);

  // Scroll drives the scene: --scroll moves the stars and hero bubbles, --sp (0–1) turns the story, and the step picks the stage.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        root.current?.style.setProperty('--scroll', String(window.scrollY));
        const box = story.current?.getBoundingClientRect();
        if (!box) return;
        const p = Math.min(1, Math.max(0, -box.top / Math.max(1, box.height - window.innerHeight)));
        root.current.style.setProperty('--sp', p.toFixed(4));
        setStep(Math.min(STEPS.length - 1, Math.round(p * (STEPS.length - 1))));
      });
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', update); window.removeEventListener('resize', update); };
  }, []);

  return (
    <div className="fin" ref={root}>
      <Stars />
      <section className="p-hero">
        <div className="hero-float" aria-hidden="true">
          {HERO_ASKS.map(([text, place, depth]) => <Bubble key={text} text={text} className={`hb ${place}`} style={{ '--d': depth }} />)}
          <Coin size={92} className="hc c1" style={{ '--d': 0.55 }} />
          <Coin size={58} className="hc c2" style={{ '--d': 0.3 }} />
        </div>
        <p className="intro">Introducing <span className="word-mark">SCOPEGUARD</span></p>
        <Words parts={[['From chat message to'], ['money received.', true]]} />
        <p className="lead">Built for India’s freelancers and small web agencies: catch extra work in a client’s chat, price it, get it approved and get paid.</p>
        <Link to={start} className="button">Get started</Link>
        <p className="tiny">Free for one project · No card needed</p>
      </section>

      <section className="story" id="how" ref={story}>
        <div className="stage"><Scene step={step} /></div>
        {STEPS.map(([eyebrow, title, text], i) => (
          <div className={`step${i === step ? ' on' : ''}`} key={eyebrow}>
            <div className="copy">
              <p className="eyebrow">{eyebrow}</p>
              <h2 className="fade">{title}</h2>
              <p>{text}</p>
            </div>
          </div>
        ))}
      </section>

      <section className="panel p-number" ref={number}>
        <p className="aside" data-reveal>*The worked example, priced by code</p>
        <h2 className="big" data-reveal><CountUp value={2655} /></h2>
        <h4 data-reveal>4.5 hours × ₹500 = ₹2,250, plus ₹405 GST. Every rupee is traced to an agreed line, a fixed rule or your own records, never to “the AI said so”.</h4>
        <Link to={start} className="button" data-reveal>Get started</Link>
      </section>
      <Ticker />

      <section className="panel p-trust" ref={trust}>
        <p className="intro" data-reveal>Beyond a yes or no</p>
        <h3 className="fade" data-reveal>Built so every verdict can be checked, not just trusted.</h3>
        <div className="tiles">
          {TRUST.map(([kind, title, text]) => (
            <div className="tile" key={title} data-reveal>
              <span className="glyph glass" aria-hidden="true">{kind}</span>
              <p className="t">{title}</p>
              <p>{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="panel p-faq" id="faq" ref={faq}>
        <h2 className="fade" data-reveal>Popular questions</h2>
        <div className="faq" data-reveal>
          {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </div>
      </section>

      <section className="panel p-cta" ref={cta}>
        <Bubble text="Can you also add a blog?" className="cb l" />
        <Coin size={110} className="cc" />
        <h2 className="fade" data-reveal>Ready to get paid for the extra work?</h2>
        <p data-reveal>Start with one project free. Paste your first client message in a minute.</p>
        <Link to={start} className="button" data-reveal>Get started</Link>
      </section>

      <footer className="foot">
        <div className="foot-top">
          <div>
            <Link to="/" className="brand"><span className="mark" aria-hidden="true">S</span>ScopeGuard</Link>
            <p>From chat message to money received.</p>
          </div>
          <nav aria-label="Footer">
            <Link to="/#how">How it works</Link>
            <Link to="/pricing">Pricing</Link>
            <Link to="/#faq">FAQ</Link>
            <Link to={start}>Get started</Link>
          </nav>
        </div>
        <p className="foot-note">AI can be wrong, so check every draft before you send it. Payment dates, interest and GST are estimates, not legal or tax advice.</p>
      </footer>
    </div>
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
