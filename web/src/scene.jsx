// The home page's 3D story, drawn in CSS: a client's chat turns into a checked, priced, approved and recorded change order.
// Everything here is decoration and hidden from screen readers; the step text next to it carries the meaning.
import { useMemo } from 'react';

// A small seeded random generator, so the stars land in the same places on every load.
const seeded = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// One layer of stars: many tiny radial gradients in a repeating tile.
const starLayer = (seed, count, tile, size, color) => {
  const r = seeded(seed);
  return Array.from({ length: count }, () =>
    `radial-gradient(${size}px ${size}px at ${Math.round(r() * tile)}px ${Math.round(r() * tile)}px, ${color}, transparent)`).join(',');
};

// The starfield behind the whole home page. Each layer drifts at its own speed as the page scrolls.
export function Stars() {
  const layers = useMemo(() => [
    { image: starLayer(7, 38, 520, 1.6, '#ffffff'), size: 520, speed: 0.04 },
    { image: starLayer(31, 22, 640, 2.2, 'rgb(180 200 255 / .9)'), size: 640, speed: 0.09 },
    { image: starLayer(97, 10, 760, 5, 'rgb(255 180 110 / .55)'), size: 760, speed: 0.16 },
  ], []);
  return (
    <div className="stars" aria-hidden="true">
      {layers.map((l, n) => (
        <i key={n} className={n === 1 ? 'twinkle' : ''} style={{ backgroundImage: l.image, backgroundSize: `${l.size}px ${l.size}px`, '--v': l.speed }} />
      ))}
    </div>
  );
}

// A gold rupee coin with a real edge.
export const Coin = ({ size = 90, className = '', style, ...rest }) => (
  <div className={`coin3d ${className}`} style={{ '--s': `${size}px`, ...style }} aria-hidden="true" {...rest}>
    <div className="spin">
      {Array.from({ length: 7 }, (_, n) => <i key={n} style={{ '--z': `${(n - 3) * 1.4}px` }} />)}
      <b>₹</b><b className="back">₹</b>
    </div>
  </div>
);

// A frosted chat bubble with a real client message in it.
export const Bubble = ({ text, className = '', style }) => (
  <div className={`bubble glass ${className}`} style={style} aria-hidden="true"><span className="dot" />{text}</div>
);

const ASKS = ['The site looks great!', 'Please add UPI payments', 'Add an Instagram link in the footer'];
const PERT = [['O', 3], ['M', 4], ['P', 8]];
const CHAIN = ['Scope saved', 'Check run', 'Order sent', 'Accepted'];

// The story scene. `step` (0–4) says which part of the story is showing.
export function Scene({ step }) {
  return (
    <div className="scene" data-step={step} aria-hidden="true">
      <div className="world">
        {/* 0. A message arrives on the freelancer's laptop. */}
        <div className="o-laptop" data-on="0">
          <div className="lid"><div className="screen">
            <p className="app"><i />ScopeGuard</p>
            <p className="msg">“Please add UPI payments…”</p>
            <p className="row"><span className="pill red">Out of scope · E1</span><span className="pill green">In scope · S1</span></p>
            <div className="bars">{[30, 52, 40, 70, 58, 84].map((h, n) => <b key={n} style={{ height: `${h}%` }} />)}</div>
          </div></div>
          <div className="base" />
        </div>
        <Coin size={86} className="o-coin" data-on="0" />
        <div className="o-bubbles" data-on="0 1">
          {ASKS.map((text, i) => <Bubble key={text} text={text} style={{ '--i': i }} />)}
        </div>

        {/* 1. Each ask is matched to a numbered line of the agreement. */}
        <svg className="o-streams" data-on="1 4" viewBox="0 0 560 560">
          <path d="M-40 150 C 120 120, 180 260, 330 210 S 520 120, 620 170" />
          <path d="M-40 300 C 140 340, 200 220, 340 300 S 520 360, 620 300" />
          <path d="M-40 420 C 120 380, 260 470, 380 400 S 540 380, 620 430" />
        </svg>
        <div className="o-cards" data-on="1">
          <div className="lcard glass bad"><b>E1</b><span>Online payments <em>not included</em></span><i>Extra</i></div>
          <div className="lcard glass good"><b>S1</b><span>5-page website</span><i>✓</i></div>
          <div className="lcard glass"><b>T2</b><span>Extra work ₹500 / hour</span><i>₹</i></div>
          <div className="shield"><span>R2</span></div>
        </div>

        {/* 2. Hours and price, worked out by code. */}
        <div className="o-calc glass" data-on="2">
          <p className="display"><small>4.5 h × ₹500 + GST</small>₹2,655</p>
          <div className="keys">{['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', '.', '=', '+'].map((k) => <i key={k} className={k === '=' ? 'eq' : ''}>{k}</i>)}</div>
        </div>
        <div className="o-pert" data-on="2">
          {PERT.map(([label, hours]) => <div key={label} className="bar glass" style={{ '--h': hours }}><b>{hours}h</b><span>{label}</span></div>)}
        </div>
        <div className="o-stack" data-on="2">
          {Array.from({ length: 6 }, (_, n) => <i key={n} style={{ '--n': n }} />)}
        </div>

        {/* 3. The client approves on their phone, with no account. 4. It is chained into the proof file. */}
        <div className="o-phone" data-on="3 4">
          <div className="screen">
            <p className="app">Change order</p>
            <p className="what">UPI payments on the site</p>
            <p className="sum"><span>4.5 h × ₹500</span><span>₹2,250</span></p>
            <p className="sum"><span>GST 18%</span><span>₹405</span></p>
            <p className="total">₹2,655</p>
            <p className="tick"><i />I approve this extra work at ₹2,655</p>
            <p className="accept">Accept</p>
          </div>
        </div>
        <div className="o-chain" data-on="4">
          {CHAIN.map((label, i) => <div key={label} className="clink" style={{ '--i': i }}><i /><span>{label}</span><small>h{i + 1}</small></div>)}
          {Array.from({ length: 4 }, (_, n) => <Coin key={n} size={34} className="runner" style={{ '--n': n }} />)}
        </div>
      </div>
    </div>
  );
}
