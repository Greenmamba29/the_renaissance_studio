import { createFileRoute } from "@tanstack/react-router";
import Page from "@/features/Quotes";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/quotes/")({
  head: () => pageHead("Quotes", "Tiered quotes, samples and terms for supply deals."),
  component: Page,
});
