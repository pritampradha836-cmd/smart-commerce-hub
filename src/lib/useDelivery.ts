import { useCallback, useEffect, useState } from "react";

import { commerce, type CommerceDelivery } from "@/lib/shared/kliv-commerce.js";

import {
  NO_DELIVERY,
  defaultDestination,
  hasRateCard,
  loadDestination,
  localeRegion,
  readDelivery,
  saveDestination,
} from "@/lib/delivery";

/** The signed-in buyer's saved delivery country, or null (a guest, or nothing saved). */
async function savedCountry(): Promise<string | null> {
  try {
    const customer = await commerce.customer.get();
    const country = customer?.shipping?.address?.country ?? customer?.address?.country;
    return typeof country === "string" && country.length === 2 ? country.toUpperCase() : null;
  } catch {
    return null;
  }
}

/**
 * The store's delivery settings and where this buyer wants the order. Starts at NO_DELIVERY, so
 * the first paint draws no delivery line rather than a placeholder that moves a moment later.
 * The destination is remembered for the visit, so the checkout page sends what the cart showed.
 */
export function useDelivery(): {
  delivery: CommerceDelivery;
  ready: boolean;
  destination: string | null;
  chooseDestination: (next: string) => void;
} {
  const [ready, setReady] = useState(false);
  const [delivery, setDelivery] = useState<CommerceDelivery>(NO_DELIVERY);
  const [destination, setDestination] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const settings = await readDelivery();
      if (!active) return;
      setDelivery(settings);
      if (!hasRateCard(settings)) {
        setReady(true);
        return;
      }
      const stored = defaultDestination(settings, [loadDestination()]);
      const chosen = stored ?? defaultDestination(settings, [
        await savedCountry(),
        localeRegion(typeof navigator === "undefined" ? [] : navigator.languages ?? [navigator.language]),
      ]);
      if (active) {
        setDestination((current) => current ?? chosen);
        setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const chooseDestination = useCallback((next: string) => {
    setDestination(next);
    saveDestination(next);
  }, []);

  return { delivery, ready, destination, chooseDestination };
}
