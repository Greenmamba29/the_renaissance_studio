import { createFileRoute } from "@tanstack/react-router";
import Page from "@/features/Activity";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/activity")({
  head: () => pageHead("Activity", "Audit log of proposals, checks and decisions."),
  component: Page,
});
