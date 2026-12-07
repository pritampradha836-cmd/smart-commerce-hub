// Attribution for the storefront's product photography.
//
// The credit travels as product data — set when the photo is ingested rather than derived from
// the image URL, which becomes a Kliv-hosted address with no photographer information in it once
// the photo is stored. It is kept whether or not a page prints it, so a shop that later wants a
// credit line, or a license that asks for one, has the names on file.
//
// A credit lives on the PHOTO, not on the product: `kliv.gallery[n].photo_credit` names the
// photographer of that photograph, and `kliv.metadata.photo_credit` mirrors the cover's. That
// matters because a product's photos routinely come from different photographers, so one name
// per product would credit the wrong person for every photo after the first. Replace a photo
// and its credit goes with it; the platform clears a photo's credit whenever it is replaced by
// one that has none of its own, so there is no second place to remember to update.

/**
 * Whether pages print the "Product photography: …" line under the photographs they show.
 *
 * Off by default: the Pexels license does not require attribution, and a line of strangers'
 * names under every product reads to a shopper as leftover scaffolding, not as the merchant's
 * shop. Set it to true when the merchant asks for visible credits, or when the photos come from
 * a source whose license requires them. The store, browse and product pages already render
 * `PhotoCredits`, so for those this is the only line to change; the cart and checkout show
 * thumbnails and carry no credit line.
 */
export const SHOW_PHOTO_CREDITS: boolean = false;

export type CreditedProductLike = {
  kliv?: {
    metadata?: Record<string, string>;
    gallery?: { photo_credit?: string | null }[];
  };
};

/**
 * Photographer names to credit for the given products' photographs, in first-seen order with
 * duplicates removed. Covers the cover photo and every gallery photo, because the page that
 * shows a gallery owes each of its photographers a name. A photo with no credit on file —
 * including one whose photograph the merchant has replaced — is silently skipped rather than
 * credited wrong.
 */
export function creditedPhotographers(products: CreditedProductLike[]): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  const add = (name: string | null | undefined) => {
    if (!name || seen.has(name)) return;
    seen.add(name);
    names.push(name);
  };
  for (const product of products) {
    add(product.kliv?.metadata?.photo_credit);
    for (const photo of product.kliv?.gallery ?? []) add(photo.photo_credit);
  }
  return names;
}
