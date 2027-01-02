import { useEffect, useRef, useState } from 'react';

/**
 * Returns an alternating CSS class (`''` on initial mount, then `classA` / `classB`)
 * whenever `signature` changes, so CSS keyframe transitions retrigger softly
 * without remounting React DOM nodes or resetting animated counters.
 */
export function usePulseTransition(signature: string): number {
  const prevSigRef = useRef(signature);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (prevSigRef.current !== signature) {
      prevSigRef.current = signature;
      setTick((prev) => prev + 1);
    }
  }, [signature]);

  return tick;
}

export function pickPulseClass(tick: number, classA: string, classB: string): string {
  if (tick === 0) return '';
  return tick % 2 === 1 ? classA : classB;
}
