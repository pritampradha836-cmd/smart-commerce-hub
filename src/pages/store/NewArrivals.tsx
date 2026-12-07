import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { db } from "@/lib/shared/kliv-database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/hooks/useAuth";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { INDUSTRIES } from "@/lib/industries";
import { content } from "@/lib/shared/kliv-content";

type Arrival = { _row_id: number; title: string; description: string | null; price: number; industry: string; image_url: string | null; badge: string | null };
const empty = { title: "", description: "", price: "", industry: "electronics", image_url: "", badge: "New" };

export default function NewArrivals() {
  useDocumentTitle("New Arrivals");
  const { user } = useAuth() as { user?: { groups?: unknown[]; isPrimaryTeam?: boolean } | null };
  const isAuthority = !!user && (user.isPrimaryTeam || (user.groups ?? []).some(() => false) ? [{ key: "authority" }] : (user.groups ?? [])).some((g) => (typeof g === "string" ? g : (g as { key?: string }).key) === "authority");
  const [editId, setEditId] = useState<number | null>(null);
  const upload = async (file?: File) => { if (!file) return; try { const m = await content.uploadFile(file, "arrivals"); setForm((f) => ({ ...f, image_url: "/content/" + m.path.replace(/^\/?(content\/)?/, "") })); toast.success("Image uploaded"); } catch { toast.error("Upload failed"); } };
  const [rows, setRows] = useState<Arrival[] | null>(null);
  const [form, setForm] = useState(empty);
  const [panel, setPanel] = useState(false);
  const [mode, setMode] = useState<"single" | "bulk">("single");
  const [bulk, setBulk] = useState("");

  const load = () => db.query<Arrival>("new_arrivals", { order: "_created_at.desc" }).then(setRows).catch(() => setRows([]));
  useEffect(() => { load(); }, []);

  const add = async () => {
    if (!form.title.trim() || !(Number(form.price) > 0)) return toast.error("Add a title and a price");
    try {
      const data = { ...form, price: Number(form.price) };
      if (editId) await db.updateOne("new_arrivals", { _row_id: `eq.${editId}` }, data); else await db.insertOne("new_arrivals", data);
      setEditId(null);
      toast.success("Product published");
      setForm(empty);
      load();
    } catch { toast.error("Only the store authority can add products"); }
  };
  const addBulk = async () => {
    const keys = INDUSTRIES.map((i) => i.key as string);
    const items = bulk.split("\n").map((l) => l.split("|").map((s) => s.trim())).filter((p) => p[0] && Number(p[1]) > 0)
      .map((p) => ({ title: p[0], price: Number(p[1]), industry: keys.includes(p[2]) ? p[2] : "electronics", badge: p[3] || "New", image_url: p[4] || "", description: p[5] || "" }));
    if (!items.length) return toast.error("Use one product per line: title | price | industry | badge");
    try { for (const it of items) await db.insertOne("new_arrivals", it); toast.success(items.length + " products published"); setBulk(""); load(); }
    catch { toast.error("Only the store authority can add products"); }
  };
  const remove = async (id: number) => {
    try { await db.deleteOne("new_arrivals", { _row_id: `eq.${id}` }); load(); }
    catch { toast.error("Only the store authority can remove products"); }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">New Arrivals</h1>
          <p className="mt-1 text-muted-foreground">Fresh products picked and published by the store authority.</p>
        </div>
        {isAuthority ? <a href="/owner" className="mr-2 text-sm underline">Owner dashboard</a> : null}
        {isAuthority ? <Button variant="outline" onClick={() => setPanel(!panel)}>{panel ? "Close authority panel" : "Authority panel"}</Button> : null}
      </div>

      {panel && (
        <div className="flex gap-2"><Button size="sm" variant={mode === "single" ? "default" : "outline"} onClick={() => setMode("single")}>Add one product</Button><Button size="sm" variant={mode === "bulk" ? "default" : "outline"} onClick={() => setMode("bulk")}>Add many at once</Button></div>
      )}
      {panel && mode === "bulk" && (
        <div className="space-y-3 rounded-2xl border bg-card p-6"><p className="text-sm text-muted-foreground">One product per line: title | price | industry (electronics, fashion, ...) | badge | image URL | description</p><textarea className="min-h-32 w-full rounded-md border bg-background p-3 text-sm" value={bulk} onChange={(e) => setBulk(e.target.value)} /><Button onClick={addBulk}>Publish all</Button></div>
      )}
      {panel && mode === "single" && (
        <div className="grid gap-3 rounded-2xl border bg-card p-6 sm:grid-cols-2">
          <Input placeholder="Product title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <Input placeholder="Price" type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
          <select className="h-10 rounded-md border bg-background px-3 text-sm" value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })}>
            {INDUSTRIES.map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}
          </select>
          <Input placeholder="Badge (e.g. New, Hot)" value={form.badge} onChange={(e) => setForm({ ...form, badge: e.target.value })} />
          <Input className="sm:col-span-2" placeholder="Image URL" value={form.image_url} onChange={(e) => setForm({ ...form, image_url: e.target.value })} />
          <Input className="sm:col-span-2" placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <input className="sm:col-span-2 text-sm" type="file" accept="image/*" onChange={(e) => upload(e.target.files?.[0])} />
          <Button className="sm:col-span-2" onClick={add}>{editId ? "Save changes" : "Publish product"}</Button>
        </div>
      )}

      {rows && rows.length === 0 && <p className="rounded-xl border p-10 text-center text-muted-foreground">No new products yet. The store authority will add them here.</p>}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {rows?.map((r) => (
          <div key={r._row_id} className="overflow-hidden rounded-2xl border bg-card">
            {r.image_url && <img src={r.image_url} alt={r.title} className="aspect-[4/3] w-full object-cover" />}
            <div className="space-y-2 p-4">
              <div className="flex items-center gap-2">
                {r.badge && <Badge>{r.badge}</Badge>}
                <span className="text-xs text-muted-foreground">{INDUSTRIES.find((i) => i.key === r.industry)?.label}</span>
              </div>
              <h3 className="font-semibold">{r.title}</h3>
              {r.description && <p className="text-sm text-muted-foreground">{r.description}</p>}
              <div className="flex items-center justify-between">
                <span className="text-lg font-bold">${r.price.toFixed(2)}</span>
                {panel && <Button size="sm" variant="ghost" onClick={() => { setEditId(r._row_id); setMode("single"); setForm({ title: r.title, description: r.description ?? "", price: String(r.price), industry: r.industry, image_url: r.image_url ?? "", badge: r.badge ?? "" }); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Edit</Button>}
                {panel && <Button size="icon" variant="ghost" onClick={() => remove(r._row_id)}><Trash2 className="h-4 w-4" /></Button>}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
