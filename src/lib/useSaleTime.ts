import { useEffect, useState } from "react";

/** Re-render at the next sale boundary, and when a suspended tab becomes active again. */
export function useSaleTime(prices: ReadonlyArray<{ sale_ends_at?: number | null }>): number {
  const [tick, setTick] = useState(0);
  const now = new Date().getTime();
  const end = prices.reduce((next, price) => {
    const time = (price.sale_ends_at ?? 0) * 1000;
    return Number.isFinite(time) && time > now ? Math.min(next, time) : next;
  }, Infinity);
  useEffect(() => {
    const refresh = () => setTick((value) => value + 1);
    const timer = Number.isFinite(end)
      ? window.setTimeout(refresh, Math.min(Math.max(0, end - new Date().getTime()), 2_147_483_647))
      : undefined;
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [end, tick]);
  return now;
}
