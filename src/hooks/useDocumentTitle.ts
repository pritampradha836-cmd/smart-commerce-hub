import { useEffect } from "react";
import { brand } from "@/lib/brand";

/**
 * Set the document title for the current page.
 *
 * @param title - The page-specific title (e.g., "Cart", "Checkout"). If provided, it's appended to the store name.
 * @param description - Optional meta description for the page.
 */
export function useDocumentTitle(
  title?: string,
  description?: string
): void {
  useEffect(() => {
    const fullTitle = title ? `${brand.name} - ${title}` : brand.name;
    document.title = fullTitle;

    if (description !== undefined) {
      // Update meta description if provided
      let metaEl = document.querySelector('meta[name="description"]');
      if (!metaEl) {
        metaEl = document.createElement("meta");
        metaEl.setAttribute("name", "description");
        document.head.appendChild(metaEl);
      }
      metaEl.setAttribute("content", description);
    }

    return () => {
      // Clean up - reset to store name on unmount
      document.title = brand.name;
    };
  }, [title, description]);
}
