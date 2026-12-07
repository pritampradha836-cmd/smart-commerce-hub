import { useCallback, useEffect, useState } from "react";
import db from "@/lib/shared/kliv-database.js";
import { useAuth } from "@/hooks/useAuth";
import type { ShopperProfile } from "@/lib/industries";

export function useShopperProfile() {
  const { user, loading: authLoading } = useAuth();
  const [profile, setProfile] = useState<ShopperProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { setProfile(null); setLoading(false); return; }
    setLoading(true);
    db.query<ShopperProfile>("shopper_profiles", { limit: 1 })
      .then((rows) => setProfile(rows[0] ?? null))
      .catch(() => setProfile(null))
      .finally(() => setLoading(false));
  }, [user, authLoading]);

  const save = useCallback(async (next: ShopperProfile) => {
    const data = { industry: next.industry, platform_style: next.platform_style, budget: next.budget, interests: next.interests };
    if (profile?._row_id) {
      await db.update("shopper_profiles", { _row_id: `eq.${profile._row_id}` }, data);
      setProfile({ ...profile, ...data });
    } else {
      const row = await db.insertOne<ShopperProfile>("shopper_profiles", data);
      setProfile(row);
    }
  }, [profile]);

  return { user, profile, loading: loading || authLoading, save };
}
