import { useEffect, useRef } from 'react';

// Fades in each [data-reveal] child when it scrolls into view. Without JavaScript support, content stays visible.
export function useReveal() {
  const ref = useRef(null);
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;
    const items = ref.current.querySelectorAll('[data-reveal]');
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('shown');
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.2 });
    items.forEach((el) => { el.classList.add('reveal'); observer.observe(el); });
    return () => observer.disconnect();
  }, []);
  return ref;
}
