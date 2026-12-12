import { useEffect, useRef, useState } from 'react';
import { animate } from 'motion';

/** Tweens between numeric values so results "count" to their new value instead of jumping. */
export function AnimatedNumber({ value, format, duration = 0.55 }: { value: number; format: (v: number) => string; duration?: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (!isFinite(value) || !isFinite(from.current)) {
      from.current = value;
      setShown(value);
      return;
    }
    const ctl = animate(from.current, value, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        from.current = v;
        setShown(v);
      },
    });
    return () => ctl.stop();
  }, [value, duration]);
  return <>{format(shown)}</>;
}
