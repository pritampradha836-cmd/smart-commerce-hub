import { Link } from "react-router-dom";
import { ArrowRight, BarChart3, Brain, Layers, ShoppingBag } from "lucide-react";
import StorefrontShell from "@/components/store/StorefrontShell";
import { Button } from "@/components/ui/button";
import { INDUSTRIES, PLATFORM_STYLES } from "@/lib/industries";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";

const HERO = "https://images.pexels.com/photos/4440842/pexels-photo-4440842.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940";

export default function Index() {
  useDocumentTitle("Smart Commerce Hub");
  return (
    <StorefrontShell>
      <section className="relative overflow-hidden rounded-3xl bg-foreground text-background">
        <img src={HERO} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />
        <div className="relative grid gap-8 px-6 py-20 md:px-14 md:py-28">
          <span className="w-fit rounded-full bg-primary px-3 py-1 text-xs font-semibold uppercase tracking-wider text-primary-foreground">Data-driven shopping</span>
          <h1 className="max-w-3xl font-display text-4xl font-bold leading-tight md:text-6xl animate-in fade-in slide-in-from-bottom-4 duration-700">
            One store. Every industry. Picks made for you.
          </h1>
          <p className="max-w-xl text-lg opacity-90">
            Tell us your industry and how you like to shop, Amazon, Flipkart, Shopify or Walmart style, and the hub tunes its catalog and insights around you.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg"><Link to="/hub">Build my profile <ArrowRight className="ml-1 h-4 w-4" /></Link></Button>
            <Button asChild size="lg" variant="secondary"><Link to="/store/browse">Browse everything</Link></Button>
          </div>
        </div>
      </section>

      <section className="mt-16">
        <h2 className="font-display text-2xl font-bold">Shop by industry</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {INDUSTRIES.map((i) => (
            <Link key={i.key} to={`/store/browse?collection=${i.key}`} className="group relative block aspect-[4/5] overflow-hidden rounded-2xl bg-paper">
              <img src={i.image} alt={i.label} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-5 text-white">
                <div className="text-lg font-semibold">{i.label}</div>
                <div className="text-sm opacity-80">{i.blurb}</div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="mt-16 grid gap-6 md:grid-cols-3">
        {[
          { icon: Layers, title: "Industry profiles", text: "Your industry, budget and interests shape what you see first." },
          { icon: Brain, title: "Smart recommendations", text: "Every product is scored against your profile, with the reasons shown." },
          { icon: BarChart3, title: "Spending insights", text: "Charts of your orders: spend over time, by industry, and top products." },
        ].map((f) => (
          <div key={f.title} className="rounded-2xl border bg-card p-6">
            <f.icon className="h-8 w-8 text-primary" />
            <h3 className="mt-4 text-lg font-semibold">{f.title}</h3>
            <p className="mt-2 text-muted-foreground">{f.text}</p>
          </div>
        ))}
      </section>

      <section className="mt-16 rounded-3xl bg-paper p-8 md:p-12">
        <h2 className="font-display text-2xl font-bold">Choose your marketplace style</h2>
        <p className="mt-2 text-muted-foreground">Each mode ranks the catalog its own way.</p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PLATFORM_STYLES.map((p) => (
            <div key={p.key} className="rounded-xl bg-card p-5 shadow-sm">
              <div className="text-xs font-semibold uppercase tracking-wider text-primary">{p.inspired}</div>
              <div className="mt-1 font-semibold">{p.label}</div>
              <p className="mt-2 text-sm text-muted-foreground">{p.rule}</p>
            </div>
          ))}
        </div>
        <Button asChild className="mt-8"><Link to="/hub"><ShoppingBag className="mr-2 h-4 w-4" />Pick my style</Link></Button>
      </section>
    </StorefrontShell>
  );
}
