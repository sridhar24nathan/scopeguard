// Decorative 3D objects drawn with CSS only (our own shapes, no image files). Hidden from screen readers.

// A glass cube that turns slowly.
export const Cube = ({ size = 120, className = '' }) => (
  <div className={`shape float ${className}`} style={{ '--s': `${size}px` }} aria-hidden="true">
    <div className="cube">{['front', 'back', 'right', 'left', 'top', 'bottom'].map((f) => <i key={f} className={f} />)}</div>
  </div>
);

// A rupee coin with a real edge, spinning on its axis.
export const Coin = ({ size = 130, className = '' }) => (
  <div className={`shape float ${className}`} style={{ '--s': `${size}px` }} aria-hidden="true">
    <div className="coin">
      {Array.from({ length: 9 }, (_, n) => <i key={n} style={{ '--z': `${(n - 4) * 1.6}px` }} />)}
      <b>₹</b><b className="back">₹</b>
    </div>
  </div>
);

// A ring of rounded tiles, tilted and turning.
export const Ring = ({ size = 150, count = 14, className = '' }) => (
  <div className={`shape float ${className}`} style={{ '--s': `${size}px`, '--n': count }} aria-hidden="true">
    <div className="ring">{Array.from({ length: count }, (_, n) => <i key={n} style={{ '--i': n }} />)}</div>
  </div>
);

// A glossy capsule.
export const Capsule = ({ size = 150, className = '' }) => (
  <div className={`shape float ${className}`} style={{ '--s': `${size}px` }} aria-hidden="true">
    <div className="capsule"><i /><i /></div>
  </div>
);
