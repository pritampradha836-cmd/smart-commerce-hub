import { useEffect, useState } from "react";
import { FileText } from "lucide-react";
import { Link, useLocation } from "react-router-dom";

import EmptyState from "@/components/feedback/EmptyState";
import ErrorState from "@/components/feedback/ErrorState";
import PageContainer from "@/components/layout/PageContainer";
import PageHeader from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Markdown } from "@/lib/markdown";
import {
  loadPolicyArticle,
  policyPageFor,
  type PolicyState,
} from "@/lib/policyPages";

/**
 * One information page — shipping, returns, terms or privacy.
 *
 * ONE COMPONENT SERVES ALL FOUR, and the route it is rendering is read from the URL rather
 * than passed in. `[[route]]` declares a component, not props, so four pages would otherwise
 * be four near-identical files. Reading the path means the route table and `POLICY_PAGES`
 * cannot drift apart: a route with no entry renders the not-found state rather than an
 * unheaded page, and an entry with no route is simply unreachable.
 *
 * THE HEADING COMES FROM THE REGISTRY, NOT THE ARTICLE. A merchant is free to retitle their
 * returns article "Changed your mind?", and the page shows that as the article's own title —
 * but the page is still Returns, and the footer link still says Returns. The two are different
 * jobs and collapsing them would make the footer read differently on every store.
 *
 * The body is the merchant's Markdown, rendered by the same subset renderer the product page
 * uses. It never becomes raw HTML: an article is authored content, and authored content must
 * not be able to inject markup into the storefront.
 */
export default function PolicyPage() {
  const { pathname } = useLocation();
  const page = policyPageFor(pathname);
  const [state, setState] = useState<PolicyState>({ status: "loading" });

  useEffect(() => {
    if (page === null) return;
    let active = true;
    setState({ status: "loading" });
    void loadPolicyArticle(page).then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, [page]);

  if (page === null) {
    return (
      <PageContainer width="wide">
        <PageHeader title="Not found" />
        <EmptyState
          action={
            <Button asChild>
              <Link to="/store">Return to store</Link>
            </Button>
          }
          icon={FileText}
          title="There is no page at this address."
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer width="wide">
      <PageHeader title={page.label} />

      {/* Reading width inside the shop's own frame, so the left edge still matches the header
          and the footer. Centering a narrower container instead would move it. */}
      <div className="max-w-3xl">
        {state.status === "loading" && (
          <p className="text-[15px] leading-[1.6] text-muted-foreground" role="status">
            Loading…
          </p>
        )}

        {state.status === "failed" && (
          <ErrorState
            message="We could not load this page just now. Try again in a moment."
            title="This page did not load"
          />
        )}

        {/*
          Nothing written yet is not an error, and this page says so rather than inventing a
          policy. The footer does not link here until the article exists, so the only way to
          read this state is to type the address — most often the merchant themselves, checking.
        */}
        {state.status === "unwritten" && (
          <EmptyState
            description={
              <>
                This store has not published its {page.label.toLowerCase()}{" "}
                information yet. The store's owner writes it on the Knowledge Base
                page in Site Settings, as a public article with the key{" "}
                {/* `bg-muted`, matching the inline-code chip the Markdown renderer already
                    paints, so the two ways a key can appear on this page look the same. */}
                <code className="rounded bg-muted px-1 py-0.5 text-xs">
                  {page.key}
                </code>
                .
              </>
            }
            icon={FileText}
            title={`No ${page.label.toLowerCase()} information yet`}
          />
        )}

        {state.status === "ready" && (
          <article>
            <h2 className="text-[22px] font-semibold leading-[1.25] text-foreground">
              {state.article.title}
            </h2>
            <div className="mt-6">
              <Markdown source={state.article.content} />
            </div>
          </article>
        )}
      </div>
    </PageContainer>
  );
}
