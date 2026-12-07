// One cart, several pages. Without a shared subscription each page keeps its own copy
// and they drift: add an item on the product page and the header count stays stale
// until the next full navigation.
//
// The store is the browser's localStorage; this is the notification layer over it.

import { useCallback, useEffect, useState } from "react";

import { CART_STORAGE_KEY, clearCart, loadCart, saveCart, type CartLine } from "@/lib/cart";

import { useSaleTime } from "@/lib/useSaleTime";

type Listener = () => void;

const listeners = new Set<Listener>();

function notify(): void {
  for (const listener of listeners) listener();
}

export function writeCart(cart: CartLine[], storageKey: string = CART_STORAGE_KEY): void {
  saveCart(cart, storageKey);
  notify();
}

/**
 * Empties the cart AND tells every mounted subscriber.
 *
 * Always clear through this, never through `cart.clearCart` directly. That function writes to
 * localStorage and returns; it does not go through `notify`, so a component that clears the cart
 * leaves the header's own copy untouched. The order-confirmation page did exactly that, and a
 * buyer who had just paid was still shown items in the cart badge until the next full page load.
 */
export function clearCartEverywhere(storageKey: string = CART_STORAGE_KEY): void {
  clearCart(storageKey);
  notify();
}

export function useCart(storageKey: string = CART_STORAGE_KEY): {
  lines: CartLine[];
  write: (next: CartLine[]) => void;
  reload: () => void;
} {
  const [lines, setLines] = useState<CartLine[]>(() => loadCart(storageKey));
  useSaleTime(lines);

  const reload = useCallback(() => {
    setLines(loadCart(storageKey));
  }, [storageKey]);

  useEffect(() => {
    listeners.add(reload);
    // Another tab may have changed the cart while this one was in the background.
    reload();
    return () => {
      listeners.delete(reload);
    };
  }, [reload]);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key === null || event.key === storageKey) reload();
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [reload, storageKey]);

  const write = useCallback(
    (next: CartLine[]) => {
      writeCart(next, storageKey);
    },
    [storageKey],
  );

  return { lines, write, reload };
}
