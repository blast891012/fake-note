import { useEffect, useState } from 'react';

/** Height of the on-screen keyboard (via visualViewport), 0 when hidden. */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const v = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setInset(v < 60 ? 0 : v);
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    update();
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return inset;
}
