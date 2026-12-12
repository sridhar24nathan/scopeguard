import { useEffect, useRef, useState } from 'react';
import { rupees } from './api.js';

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Headline that rises word by word. parts: [text, emphasised?]
export function Words({ parts }) {
  let i = 0;
  const words = parts.flatMap(([text, em]) => text.split(' ').map((word) => ({ word, em })));
  return (
    <h1 aria-label={words.map((w) => w.word).join(' ')}>
      {words.map(({ word, em }) => {
        const delay = { animationDelay: `${i * 90}ms` };
        return (
          <span aria-hidden="true" key={i++}>
            <span className="word"><span style={delay}>{em ? <em>{word}</em> : word}</span></span>{' '}
          </span>
        );
      })}
    </h1>
  );
}

const MESSAGE = 'Bro, website la UPI payment option um add panna mudiyuma?';

// A scripted illustration, labelled "Example" on screen. It does not call the AI.
export function Demo() {
  const [typed, setTyped] = useState(() => (calm() ? MESSAGE.length : 0));
  const [stage, setStage] = useState(() => (calm() ? 4 : 0));
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (calm()) return;
    setTyped(0);
    setStage(0);
    const timers = [];
    const later = (fn, ms) => timers.push(setTimeout(fn, ms));
    const start = 900, speed = 40, done = start + MESSAGE.length * speed;
    for (let n = 1; n <= MESSAGE.length; n++) later(() => setTyped(n), start + n * speed);
    [250, 1500, 2000, 2500].forEach((ms, i) => later(() => setStage(i + 1), done + ms));
    return () => timers.forEach(clearTimeout);
  }, [run]);

  const shown = (n) => (stage >= n ? 'step on' : 'step');
  return (
    <figure className={stage === 1 ? 'demo scanning' : 'demo'}>
      <figcaption><span><i className="dots" aria-hidden="true" />Example · scope check</span><span>{stage === 1 ? 'Checking scope…' : stage >= 4 ? 'Ready to send' : 'Incoming request'}</span></figcaption>
      <p className="bubble" aria-label={MESSAGE}>
        <span aria-hidden="true">“{MESSAGE.slice(0, typed)}<span className="hidden-text">{MESSAGE.slice(typed)}</span>”</span>
      </p>
      <p className={shown(2)}><span className="tag out_of_scope">Out of scope</span></p>
      <p className={shown(3)}>Exclusion: <strong>Online payments</strong></p>
      <div className={`total ${shown(4)}`}><span>Change order · 4.5 h × ₹500</span><strong>{stage >= 4 ? <CountUp value={2250} /> : rupees(0)}</strong></div>
      <button type="button" className="link replay" onClick={() => setRun(run + 1)} disabled={stage < 4}>Replay</button>
    </figure>
  );
}

// Rolls a rupee amount from its previous value to the new one.
export function CountUp({ value }) {
  const [shown, setShown] = useState(() => (calm() ? value : 0));
  const from = useRef(shown);
  useEffect(() => {
    if (calm()) { setShown(value); return; }
    const origin = from.current;
    let frame, begin;
    const tick = (now) => {
      begin ??= now;
      const t = Math.min((now - begin) / 900, 1);
      from.current = Math.round(origin + (value - origin) * (1 - (1 - t) ** 3));
      setShown(from.current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return rupees(shown);
}

const PHRASES = ['“Can you also add…”', '“Just one small change”', '“Ek logo bhi bana do”', '“Innum oru page venum”', '“It should be quick, no?”'];

export function Ticker() {
  return (
    <div className="ticker" aria-hidden="true">
      <div>{[...PHRASES, ...PHRASES].map((p, i) => <span key={i}>{p}</span>)}</div>
    </div>
  );
}

// Lets a soft light follow the pointer across cards.
export function spotlight(e) {
  const card = e.target.closest('.card');
  if (!card) return;
  const box = card.getBoundingClientRect();
  card.style.setProperty('--x', `${e.clientX - box.left}px`);
  card.style.setProperty('--y', `${e.clientY - box.top}px`);
}
