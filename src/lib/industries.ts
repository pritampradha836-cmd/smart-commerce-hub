import { listCollectionItems, type CatalogItem } from "@/lib/catalogClient";
import { leadPrice } from "@/lib/catalog";

export type IndustryKey = "electronics" | "fashion" | "grocery" | "home";
export type PlatformStyle = "amazon" | "flipkart" | "shopify" | "walmart";
export type Budget = "low" | "mid" | "high";

export const INDUSTRIES: { key: IndustryKey; label: string; blurb: string; image: string }[] = [
  { key: "electronics", label: "Electronics", blurb: "Audio, gadgets and smart tech", image: "https://images.pexels.com/photos/7772548/pexels-photo-7772548.jpeg?auto=compress&cs=tinysrgb&h=650&w=940" },
  { key: "fashion", label: "Fashion", blurb: "Everyday wear and accessories", image: "https://images.pexels.com/photos/15870127/pexels-photo-15870127.jpeg?auto=compress&cs=tinysrgb&h=650&w=940" },
  { key: "grocery", label: "Grocery & Kitchen", blurb: "Pantry staples and brewing gear", image: "https://images.pexels.com/photos/12482292/pexels-photo-12482292.jpeg?auto=compress&cs=tinysrgb&h=650&w=940" },
  { key: "home", label: "Home & Outdoors", blurb: "Decor, carry and the trail", image: "https://images.pexels.com/photos/34526806/pexels-photo-34526806.jpeg?auto=compress&cs=tinysrgb&h=650&w=940" },
];

/** Marketplace-inspired shopping modes. Each one changes how recommendations are ranked. */
export const PLATFORM_STYLES: { key: PlatformStyle; label: string; inspired: string; rule: string }[] = [
  { key: "amazon", label: "Everything store", inspired: "Amazon-style", rule: "Wide range across all industries, best fit for you first" },
  { key: "flipkart", label: "Value deals", inspired: "Flipkart-style", rule: "Lowest prices and active sales first" },
  { key: "shopify", label: "Indie brands", inspired: "Shopify-style", rule: "Only your chosen industry, premium craft first" },
  { key: "walmart", label: "Everyday low price", inspired: "Walmart-style", rule: "Everyday essentials under your budget" },
];

export const BUDGETS: { key: Budget; label: string; max: number }[] = [
  { key: "low", label: "Under $30", max: 3000 },
  { key: "mid", label: "$30 – $80", max: 8000 },
  { key: "high", label: "$80+", max: Number.POSITIVE_INFINITY },
];

export type ShopperProfile = {
  _row_id?: number;
  industry: IndustryKey;
  platform_style: PlatformStyle;
  budget: Budget;
  interests: string;
};

export type ShelvedItem = CatalogItem & { industry: IndustryKey };

/** One request per industry shelf: four in total. */
export async function loadShelves(): Promise<ShelvedItem[]> {
  const shelves = await Promise.all(
    INDUSTRIES.map(async (i) => (await listCollectionItems(i.key, 50).catch(() => [])).map((item) => ({ ...item, industry: i.key }))),
  );
  return shelves.flat();
}

export function priceOf(item: CatalogItem): number {
  const p = leadPrice(item.prices);
  if (!p) return Number.POSITIVE_INFINITY;
  return p.sale_amount ?? p.unit_amount;
}

/** Scored recommendations: industry match, budget fit, interest keywords and the marketplace mode. */
export function recommend(items: ShelvedItem[], profile: ShopperProfile): (ShelvedItem & { score: number; reasons: string[] })[] {
  const budget = BUDGETS.find((b) => b.key === profile.budget)!;
  const keywords = profile.interests.toLowerCase().split(/[,\s]+/).filter((w) => w.length > 2);
  const scored = items.map((item) => {
    let score = 0;
    const reasons: string[] = [];
    const price = priceOf(item);
    if (item.industry === profile.industry) { score += 50; reasons.push("Your industry"); }
    if (price <= budget.max) { score += 25; reasons.push("In budget"); }
    const text = `${item.product.name} ${item.product.description ?? ""}`.toLowerCase();
    const hits = keywords.filter((k) => text.includes(k));
    if (hits.length) { score += 15 * hits.length; reasons.push(`Matches "${hits[0]}"`); }
    const lp = leadPrice(item.prices);
    switch (profile.platform_style) {
      case "flipkart":
        score += Math.max(0, 30 - price / 300);
        if (lp?.sale_amount != null) { score += 20; reasons.push("On sale"); }
        break;
      case "shopify":
        if (item.industry !== profile.industry) score -= 100;
        score += Math.min(20, price / 500);
        break;
      case "walmart":
        if (price > budget.max) score -= 40;
        score += Math.max(0, 20 - price / 500);
        break;
      default:
        score += 5;
    }
    return { ...item, score: Math.round(score), reasons };
  });
  return scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
}
