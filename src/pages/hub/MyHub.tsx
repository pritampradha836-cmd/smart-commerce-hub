import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import LoadingState from "@/components/feedback/LoadingState";
import StorePrice from "@/components/store/StorePrice";
import { useShopperProfile } from "@/hooks/useShopperProfile";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { BUDGETS, INDUSTRIES, PLATFORM_STYLES, loadShelves, recommend, type ShelvedItem, type ShopperProfile } from "@/lib/industries";
import { leadPrice, primaryImage, productPath } from "@/lib/catalog";

function Choice({ active, onClick, title, sub }: { active: boolean; onClick: () => void; title: string; sub?: string }) {
  return (
    <button type="button" onClick={onClick}
      className={`rounded-xl border p-4 text-left transition ${active ? "border-primary bg-primary/10 ring-2 ring-primary" : "bg-card hover:border-primary/50"}`}>
      <div className="font-semibold">{title}</div>
      {sub && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
    </button>
  );
}

export default function MyHub() {
  useDocumentTitle("My Hub");
  const { profile, loading, save } = useShopperProfile();
  const [draft, setDraft] = useState<ShopperProfile>({ industry: "electronics", platform_style: "amazon", budget: "mid", interests: "" });
  const [items, setItems] = useState<ShelvedItem[] | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (profile) setDraft(profile); }, [profile]);
  useEffect(() => { loadShelves().then(setItems).catch(() => setItems([])); }, []);

  const recs = useMemo(() => (items ? recommend(items, draft).slice(0, 8) : []), [items, draft]);

  if (loading) return <LoadingState label="Loading" />;

  const onSave = async () => {
    setSaving(true);
    try { await save(draft); toast.success("Profile saved"); }
    catch { toast.error("Couldn't save your profile"); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-10">
      <div>
        <h1 className="font-display text-3xl font-bold">My Hub</h1>
        <p className="mt-1 text-muted-foreground">Set your industry and shopping style. Recommendations update as you choose.</p>
      </div>

      <div className="grid gap-8 lg:grid-cols-[1fr_1.3fr]">
        <div className="space-y-6 rounded-2xl border bg-card p-6">
          <div>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Your industry</h2>
            <div className="grid grid-cols-2 gap-3">
              {INDUSTRIES.map((i) => <Choice key={i.key} active={draft.industry === i.key} onClick={() => setDraft({ ...draft, industry: i.key })} title={i.label} sub={i.blurb} />)}
            </div>
          </div>
          <div>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Marketplace style</h2>
            <div className="grid grid-cols-2 gap-3">
              {PLATFORM_STYLES.map((p) => <Choice key={p.key} active={draft.platform_style === p.key} onClick={() => setDraft({ ...draft, platform_style: p.key })} title={p.inspired} sub={p.rule} />)}
            </div>
          </div>
          <div>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Budget per item</h2>
            <div className="grid grid-cols-3 gap-3">
              {BUDGETS.map((b) => <Choice key={b.key} active={draft.budget === b.key} onClick={() => setDraft({ ...draft, budget: b.key })} title={b.label} />)}
            </div>
          </div>
          <div>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Interests</h2>
            <Input value={draft.interests} onChange={(e) => setDraft({ ...draft, interests: e.target.value })} placeholder="e.g. coffee, cotton, wireless" />
          </div>
          <Button onClick={onSave} disabled={saving} className="w-full">{saving ? "Saving…" : profile ? "Update profile" : "Save profile"}</Button>
        </div>

        <div>
          <h2 className="mb-4 flex items-center gap-2 text-xl font-semibold"><Sparkles className="h-5 w-5 text-primary" /> Recommended for you</h2>
          {items === null ? <LoadingState label="Loading" /> : recs.length === 0 ? (
            <p className="text-muted-foreground">Nothing matches yet. Try a wider budget.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {recs.map((r) => {
                const img = primaryImage(r.product);
                const p = leadPrice(r.prices);
                return (
                  <Link key={r.product.id} to={productPath(r.product.id, r.product.kliv?.uuid)} className="group flex gap-4 rounded-xl border bg-card p-3 transition hover:shadow-md">
                    <div className="h-24 w-24 shrink-0 overflow-hidden rounded-lg bg-paper">
                      {img && <img src={img} alt="" className="h-full w-full object-cover transition group-hover:scale-105" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{r.product.name}</div>
                      {p && <div className="text-sm"><StorePrice price={p} currency={p.currency} /></div>}
                      <div className="mt-2 flex flex-wrap gap-1">
                        {r.reasons.slice(0, 2).map((reason) => <Badge key={reason} variant="secondary" className="text-[10px]">{reason}</Badge>)}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">Match score {r.score}</div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
