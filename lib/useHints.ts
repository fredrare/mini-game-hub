import { useCallback, useEffect, useRef, useState } from "react";

const COOLDOWN_MS = 30_000;

// Hint economy shared by the games:
//  • You begin each puzzle with one hint ready.
//  • Spending a hint starts a 30s cooldown; the next hint arrives when it ends.
//  • The cooldown only runs *after* a hint is used — hints never stockpile
//    while you sit idle.
//
// Pass a value that changes on each new puzzle as `resetKey` to refill.
export function useHints(resetKey: unknown) {
  const [available, setAvailable] = useState(1);
  const [cooldownLeft, setCooldownLeft] = useState(0); // ms until the next hint
  const availRef = useRef(1);
  const nextAtRef = useRef<number | null>(null); // when the next hint unlocks

  const setAvail = useCallback((n: number) => {
    availRef.current = n;
    setAvailable(n);
  }, []);

  // Refill on a new puzzle.
  useEffect(() => {
    setAvail(1);
    nextAtRef.current = null;
    setCooldownLeft(0);
  }, [resetKey, setAvail]);

  // Cooldown ticker.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      if (nextAtRef.current != null) {
        const left = nextAtRef.current - performance.now();
        if (left <= 0) {
          nextAtRef.current = null;
          setCooldownLeft(0);
          setAvail(availRef.current + 1);
        } else {
          setCooldownLeft(left);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [setAvail]);

  // Spend a hint. Returns false if none are available.
  const useHint = useCallback((): boolean => {
    if (availRef.current <= 0) return false;
    setAvail(availRef.current - 1);
    if (nextAtRef.current == null) {
      nextAtRef.current = performance.now() + COOLDOWN_MS;
    }
    return true;
  }, [setAvail]);

  return { available, cooldownLeft, useHint };
}
