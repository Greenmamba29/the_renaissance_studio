import { createFileRoute } from "@tanstack/react-router";
import Page from "@/features/Settings";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/settings")({
  head: () => pageHead("Settings", "Profile, approval policy and demo data."),
  component: Page,
});
