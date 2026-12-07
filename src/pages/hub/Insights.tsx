import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { commerce, formatMoney, type OrderDtoSchema } from "@/lib/shared/kliv-commerce.js";
import LoadingState from "@/components/feedback/LoadingState";
import { Button } from "@/components/ui/button";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useShopperProfile } from "@/hooks/useShopperProfile";
import { INDUSTRIES, loadShelves, type IndustryKey, type ShelvedItem } from "@/lib/industries";

const COLORS = ["var(--primary)", "hsl(28 90% 55%)", "hsl(152 45% 40%)", "hsl(280 50% 55%)", "hsl(0 0% 60%)"];

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border bg-card p-5">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
    </div>
  );
}

export default function Insights() {
  useDocumentTitle("Insights");
  const { profile } = useShopperProfile();
  const [orders, setOrders] = useState<OrderDtoSchema[] | null>(null);
  const [shelves, setShelves] = useState<ShelvedItem[]>([]);
  const [error, setError] = useState(false);

  useEffect(() => {
    commerce.orders.list({ limit: 100 }).then((p) => setOrders(p.data ?? [])).catch(() => { setError(true); setOrders([]); });
    loadShelves().then(setShelves).catch(() => {});
  }, []);

  const data = useMemo(() => {
    if (!orders) return null;
    const industryOf = new Map<string, IndustryKey>();
    shelves.forEach((s) => industryOf.set(s.product.id, s.industry));
    const currency = orders[0]?.currency ?? "usd";
    let total = 0, units = 0;
    const byMonth = new Map<string, number>();
    const byIndustry = new Map<string, number>();
    const byProduct = new Map<string, { name: string; units: number; amount: number }>();
    for (const o of orders) {
      total += o.amount_total;
      const d = new Date(o.created * 1000);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      byMonth.set(key, (byMonth.get(key) ?? 0) + o.amount_total);
      for (const li of o.line_items ?? []) {
        units += li.quantity;
        const ind = (li.product_id && industryOf.get(li.product_id)) || "other";
        byIndustry.set(ind, (byIndustry.get(ind) ?? 0) + li.amount);
        const name = li.description ?? "Item";
        const prev = byProduct.get(name) ?? { name, units: 0, amount: 0 };
        byProduct.set(name, { name, units: prev.units + li.quantity, amount: prev.amount + li.amount });
      }
    }
    const label = (k: string) => INDUSTRIES.find((i) => i.key === k)?.label ?? "Other";
    const months = [...byMonth.entries()].sort().map(([m, v]) => ({ month: m, spend: v / 100 }));
    return {
      currency, total, units,
      avg: orders.length ? total / orders.length : 0,
      months,
      industries: [...byIndustry.entries()].map(([k, v]) => ({ name: label(k), value: v / 100 })),
      products: [...byProduct.values()].sort((a, b) => b.units - a.units).slice(0, 5),
      topIndustry: [...byIndustry.entries()].sort((a, b) => b[1] - a[1])[0]?.[0],
    };
  }, [orders, shelves]);

  if (!data) return <LoadingState label="Loading insights" />;

  const money = (n: number) => formatMoney(Math.round(n), data.currency);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold">Your shopping insights</h1>
        <p className="mt-1 text-muted-foreground">Analysis of every order you've placed in the hub.</p>
      </div>
      {error && <p className="text-destructive">Couldn't load your orders right now.</p>}
      {orders!.length === 0 ? (
        <div className="rounded-2xl border bg-card p-10 text-center">
          <p className="text-lg font-medium">No orders yet</p>
          <p className="mt-1 text-muted-foreground">Place your first order and your charts appear here.</p>
          <Button asChild className="mt-4"><Link to="/hub">See my recommendations</Link></Button>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Total spent" value={money(data.total)} />
            <Stat label="Orders" value={String(orders!.length)} />
            <Stat label="Average order" value={money(data.avg)} />
            <Stat label="Items bought" value={String(data.units)} />
          </div>
          {profile && data.topIndustry && data.topIndustry !== profile.industry && (
            <div className="rounded-2xl border border-primary/40 bg-primary/10 p-4 text-sm">
              You spend most on <b>{INDUSTRIES.find((i) => i.key === data.topIndustry)?.label ?? "other items"}</b>, but your profile says <b>{INDUSTRIES.find((i) => i.key === profile.industry)?.label}</b>. <Link to="/hub" className="underline">Update your profile</Link> for better picks.
            </div>
          )}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border bg-card p-5">
              <h2 className="mb-4 font-semibold">Spend by month</h2>
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={data.months}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="month" fontSize={12} /><YAxis fontSize={12} /><Tooltip /><Line type="monotone" dataKey="spend" stroke="var(--primary)" strokeWidth={3} /></LineChart>
              </ResponsiveContainer>
            </div>
            <div className="rounded-2xl border bg-card p-5">
              <h2 className="mb-4 font-semibold">Spend by industry</h2>
              <ResponsiveContainer width="100%" height={240}>
                <PieChart><Pie data={data.industries} dataKey="value" nameKey="name" innerRadius={50} outerRadius={90} label={(e) => e.name}>
                  {data.industries.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie><Tooltip /></PieChart>
              </ResponsiveContainer>
            </div>
            <div className="rounded-2xl border bg-card p-5 lg:col-span-2">
              <h2 className="mb-4 font-semibold">Top products by units</h2>
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={data.products}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="name" fontSize={11} /><YAxis allowDecimals={false} fontSize={12} /><Tooltip /><Bar dataKey="units" fill="var(--primary)" radius={[6, 6, 0, 0]} /></BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
