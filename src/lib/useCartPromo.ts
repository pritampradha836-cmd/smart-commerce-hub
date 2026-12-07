import { useCallback, useEffect, useRef, useState } from "react";

import type { CartLine } from "@/lib/cart";
import { clearPromoCode, DELIVERY_CODE_STORAGE_KEY, interpretPromo, loadPromoCode, PROMO_STORAGE_KEY, savePromoCode, type PromoOutcome } from "@/lib/promo";
import { saleUnitAmount } from "@/lib/salePrice";
import { commerce } from "@/lib/shared/kliv-commerce.js";

type CodeKind = "goods" | "delivery";
type Slots = Record<CodeKind, string | null>;
type Answer = { question: string; goods: PromoOutcome | null; delivery: PromoOutcome | null };

/** Each validated code replaces its kind's slot. Failed entries occupy no slot and cannot return later. */
export function useCartPromo(lines: CartLine[], subtotal: number | null, currency: string | null) {
  const [slots, setSlots] = useState<Slots>(() => ({ goods: loadPromoCode(), delivery: loadPromoCode(DELIVERY_CODE_STORAGE_KEY) }));
  const [entry, setEntry] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const validated = useRef<string | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const basket = JSON.stringify({ items: lines.map((line) => [line.price_id, line.quantity, saleUnitAmount(line)]), subtotal, currency });
  const question = JSON.stringify({ ...slots, basket });

  useEffect(() => {
    if (subtotal === null || currency === null || (entry === null && validated.current === question)) return;
    let active = true;
    const requests = [slots.goods, slots.delivery, entry].filter((code): code is string => code !== null);
    Promise.all(requests.map(async (code) => {
      try {
        const validation = await commerce.promotionCodes.validate({ code, currency, subtotal_amount: subtotal });
        return { kind: validation.kind ?? "goods", outcome: interpretPromo(code, validation, subtotal, currency) };
      } catch (reason: unknown) {
        return { kind: "goods" as const, outcome: { usable: false as const, reason: reason instanceof Error
          ? reason.message : "That promotion code was not accepted." } };
      }
    })).then((results) => {
      if (!active) return;
      const next: Slots = { goods: null, delivery: null };
      const outcomes: Pick<Answer, CodeKind> = { goods: null, delivery: null };
      for (const { kind, outcome } of results) {
        if (outcome.usable) { next[kind] = outcome.code; outcomes[kind] = outcome; }
        else setFailure(outcome.reason);
      }
      for (const kind of ["goods", "delivery"] as const) {
        const key = kind === "goods" ? PROMO_STORAGE_KEY : DELIVERY_CODE_STORAGE_KEY;
        if (next[kind] === null) clearPromoCode(key);
        else savePromoCode(next[kind], key);
      }
      validated.current = JSON.stringify({ ...next, basket });
      setSlots((prior) => prior.goods === next.goods && prior.delivery === next.delivery ? prior : next);
      setEntry(null);
      setAnswer({ ...outcomes, question: JSON.stringify({ ...next, basket }) });
    });
    return () => { active = false; };
  }, [slots.goods, slots.delivery, entry, question, basket, subtotal, currency]);

  const checking = entry !== null || ((slots.goods !== null || slots.delivery !== null) && answer?.question !== question);
  const promo = answer?.goods?.usable && slots.goods === answer.goods.code ? answer.goods : null;
  const deliveryPromo = answer?.delivery?.usable && slots.delivery === answer.delivery.code ? answer.delivery : null;
  const reject = useCallback((code: string, message: string) => {
    setFailure(message);
    setSlots((prior) => {
      const next = { ...prior };
      for (const kind of ["goods", "delivery"] as const) {
        if (prior[kind]?.toUpperCase() === code.toUpperCase()) {
          next[kind] = null;
          clearPromoCode(kind === "goods" ? PROMO_STORAGE_KEY : DELIVERY_CODE_STORAGE_KEY);
        }
      }
      return next;
    });
  }, []);
  function apply(code: string) { setFailure(null); setEntry(code); }
  function remove(kind: CodeKind = "goods") {
    setFailure(null);
    clearPromoCode(kind === "goods" ? PROMO_STORAGE_KEY : DELIVERY_CODE_STORAGE_KEY);
    setSlots((prior) => ({ ...prior, [kind]: null }));
  }
  return { promo, deliveryPromo, failure, checking, apply, remove, reject };
}
