import { createFileRoute } from "@tanstack/react-router";
import Page from "@/features/Connections";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/connections")({
  head: () => pageHead("Connections", "Zoom, Accio, LiveKit, Mercur and Stripe connections."),
  component: Page,
});
