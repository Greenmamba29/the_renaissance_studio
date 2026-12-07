import { createFileRoute } from "@tanstack/react-router";
import Page from "@/features/Approvals";
import { pageHead } from "@/lib/head";

export const Route = createFileRoute("/approvals")({
  head: () => pageHead("Approvals", "Approve, change or deny what the agents propose."),
  component: Page,
});
