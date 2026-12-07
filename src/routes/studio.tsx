import { createFileRoute } from "@tanstack/react-router";
import Page from "@/features/Studio";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/studio")({
  head: () => pageHead("Studio", "Schedule shows and list lots."),
  component: Page,
});
