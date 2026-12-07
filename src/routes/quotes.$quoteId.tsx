import { createFileRoute } from "@tanstack/react-router";
import QuoteDetail from "@/features/QuoteDetail";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/quotes/$quoteId")({
  head: () => pageHead("Quote", "Quote detail with tiers, terms and sample status."),
  component: Page,
});

function Page() {
  const { quoteId } = Route.useParams();
  return <QuoteDetail quoteId={quoteId} />;
}
