import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import functions from "@/lib/shared/kliv-functions.js";
import { formatMoney } from "@/lib/shared/kliv-commerce.js";
import LoadingState from "@/components/feedback/LoadingState";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";

type Sales = { currency: string; orderCount: number; revenue: number; customers: number; byMonth: { month: string; amount: number }[]; top: { name: string; units: number; revenue: number }[] };

export default function OwnerDashboard() {
  useDocumentTitle("Owner dashboard");
  const [d, setD] = useState<Sales | null>(null);
  const [denied, setDenied] = useState(false);
  useEffect(() => { functions.get<Sales>("owner-sales").then(setD).catch(() => setDenied(true)); }, []);
  if (denied) return <div className="mx-auto max-w-xl p-10 text-center text-muted-foreground">The owner dashboard is only for the store authority.</div>;
  if (!d) return <LoadingState label="Loading sales" />;
  const m = (n: number) => formatMoney(n, d.currency);
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <h1 className="text-3xl font-bold">Owner dashboard</h1>
      <div className="grid gap-4 sm:grid-cols-3">
        {[["Revenue", m(d.revenue)], ["Orders", String(d.orderCount)], ["Customers", String(d.customers)]].map(([l, v]) => (
          <div key={l} className="rounded-2xl border bg-card p-5"><div className="text-sm text-muted-foreground">{l}</div><div className="mt-1 text-2xl font-bold">{v}</div></div>
        ))}
      </div>
      {d.byMonth.length === 0 ? <p className="rounded-xl border p-10 text-center text-muted-foreground">No orders yet.</p> : (
        <div className="rounded-2xl border p-5"><h2 className="mb-3 font-semibold">Sales by month</h2>
          <div className="h-64"><ResponsiveContainer><BarChart data={d.byMonth.map((x) => ({ ...x, amount: x.amount / 100 }))}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" /><YAxis /><Tooltip /><Bar dataKey="amount" fill="var(--primary)" /></BarChart></ResponsiveContainer></div>
        </div>
      )}
      {d.top.length > 0 && (
        <div className="rounded-2xl border p-5"><h2 className="mb-3 font-semibold">Top products</h2>
          {d.top.map((t) => <div key={t.name} className="flex justify-between border-b py-2 last:border-0"><span>{t.name} <span className="text-muted-foreground">×{t.units}</span></span><span className="tabular-nums">{m(t.revenue)}</span></div>)}
        </div>
      )}
    </div>
  );
}
