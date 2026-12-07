import { createFileRoute } from "@tanstack/react-router";
import Page from "@/features/Floor";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/floor")({
  head: () => pageHead("Floor", "Live wholesale shows with an AI sourcing agent in every room."),
  component: Page,
});
