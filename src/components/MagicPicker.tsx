import { useState } from 'react';

/** Discreet 1–9 keypad shown twice: tens digit, then units digit (or once, `single`). */
export default function MagicPicker({
  onDone,
  onCancel,
  single = false,
}: {
  onDone: (n: number) => void;
  onCancel: () => void;
  single?: boolean;
}) {
  const [first, setFirst] = useState<number | null>(null);

  const pick = (d: number) => {
    if (single) onDone(d);
    else if (first === null) setFirst(d);
    else onDone(first * 10 + d);
  };

  return (
    <div className="magic-backdrop" onPointerDown={onCancel}>
      <div key={first === null ? 'a' : 'b'} className="magic-pad" onPointerDown={(e) => e.stopPropagation()}>
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
          <button key={d} className="magic-key" onClick={() => pick(d)}>
            {d}
          </button>
        ))}
      </div>
    </div>
  );
}
